import hashlib
import hmac
import json
import uuid
from datetime import UTC, datetime
from decimal import Decimal

import httpx
from app.core.config import get_settings
from app.core.errors import (
    BadRequestError,
    ConflictError,
    ForbiddenError,
    NotFoundError,
)
from app.models.payment import Payment
from app.models.user import User
from app.repositories.booking_repository import BookingRepository
from app.repositories.event_repository import EventRepository
from app.schemas.booking import BookingPublic
from app.schemas.payment import (
    CreateOrderResponse,
    PaymentConfigResponse,
    VerifyPaymentRequest,
)
from app.services.booking_service import _normalize_utc, to_booking_public
from sqlalchemy import select
from sqlalchemy.orm import Session

RAZORPAY_ORDERS_URL = "https://api.razorpay.com/v1/orders"


class PaymentService:
    """Razorpay order creation, cryptographic signature verification, and webhook reconciliation."""

    def __init__(self, session: Session) -> None:
        self.session = session
        self.events = EventRepository(session)
        self.bookings = BookingRepository(session)

    @staticmethod
    def get_config() -> PaymentConfigResponse:
        settings = get_settings()
        return PaymentConfigResponse(
            razorpay_enabled=settings.razorpay_enabled,
            key_id=settings.razorpay_key_id if settings.razorpay_enabled else None,
            currency=settings.razorpay_currency,
        )

    def create_order(
        self, *, event_id: uuid.UUID, quantity: int, user: User
    ) -> CreateOrderResponse:
        settings = get_settings()
        if not settings.razorpay_enabled:
            raise BadRequestError(
                code="PAYMENT_GATEWAY_NOT_CONFIGURED",
                message="Razorpay payment gateway is not configured.",
            )

        event = self.events.get_by_id(event_id)
        if event is None:
            raise NotFoundError(code="EVENT_NOT_FOUND", message="Event not found.")
        if event.status != "published":
            raise ConflictError(
                code="EVENT_NOT_BOOKABLE",
                message="This event is not open for booking.",
            )

        now = datetime.now(UTC)
        starts_at = _normalize_utc(event.starts_at)
        assert starts_at is not None
        if starts_at <= now:
            raise ConflictError(
                code="EVENT_ALREADY_STARTED",
                message="Past or already-started events cannot be booked.",
            )
        if event.available_seats < quantity:
            raise ConflictError(
                code="INSUFFICIENT_SEATS",
                message="The requested number of tickets is not available.",
                details={"available_seats": event.available_seats},
            )

        unit_price = Decimal(event.ticket_price)
        amount_paise = int((unit_price * quantity * 100).quantize(Decimal("1")))
        if amount_paise <= 0:
            raise BadRequestError(
                code="FREE_EVENT_NO_PAYMENT",
                message="Free events do not require a payment order.",
            )

        receipt_ref = f"evt_{str(event.id).split('-')[0]}_{int(now.timestamp())}"
        try:
            resp = httpx.post(
                RAZORPAY_ORDERS_URL,
                auth=(settings.razorpay_key_id, settings.razorpay_key_secret),
                json={
                    "amount": amount_paise,
                    "currency": settings.razorpay_currency,
                    "receipt": receipt_ref[:40],
                    "notes": {
                        "event_id": str(event.id),
                        "user_id": str(user.id),
                        "quantity": str(quantity),
                    },
                },
                timeout=10.0,
            )
            resp.raise_for_status()
            order_data = resp.json()
        except httpx.HTTPError as exc:
            raise BadRequestError(
                code="PAYMENT_PROVIDER_ERROR",
                message="Unable to create payment order with Razorpay.",
            ) from exc

        order_id = str(order_data["id"])
        payment = Payment(
            user_id=user.id,
            event_id=event.id,
            quantity=quantity,
            unit_price=unit_price,
            amount_paise=amount_paise,
            currency=settings.razorpay_currency,
            provider="razorpay",
            provider_order_id=order_id,
            status="created",
        )
        self.session.add(payment)
        self.session.commit()
        self.session.refresh(payment)

        return CreateOrderResponse(
            payment_id=payment.id,
            order_id=order_id,
            amount_paise=amount_paise,
            currency=settings.razorpay_currency,
            key_id=settings.razorpay_key_id,
            event_name=event.name,
        )

    def _complete_paid_order(self, payment: Payment, provider_payment_id: str) -> BookingPublic:
        if payment.status == "paid" and payment.booking_id is not None:
            existing = self.bookings.get_by_id_with_event(payment.booking_id)
            if existing is not None:
                return to_booking_public(existing)

        now = datetime.now(UTC)
        decremented = self.bookings.atomic_decrement_seats(payment.event_id, payment.quantity, now)
        if decremented is None:
            payment.status = "failed"
            payment.updated_at = now
            self.session.commit()
            raise ConflictError(
                code="INSUFFICIENT_SEATS",
                message="Seats sold out before payment verification completed.",
            )

        total_price = (Decimal(payment.unit_price) * payment.quantity).quantize(Decimal("0.01"))
        try:
            booking = self.bookings.create_booking(
                user_id=payment.user_id,
                event_id=payment.event_id,
                quantity=payment.quantity,
                unit_price=Decimal(payment.unit_price),
                total_price=total_price,
                booked_at=now,
            )
            payment.booking_id = booking.id
            payment.provider_payment_id = provider_payment_id
            payment.status = "paid"
            payment.updated_at = now
            self.session.commit()
        except Exception:
            self.session.rollback()
            raise

        loaded = self.bookings.get_by_id_with_event(booking.id)
        assert loaded is not None
        return to_booking_public(loaded)

    def verify_payment(self, payload: VerifyPaymentRequest, user: User) -> BookingPublic:
        settings = get_settings()
        if not settings.razorpay_enabled:
            raise BadRequestError(
                code="PAYMENT_GATEWAY_NOT_CONFIGURED",
                message="Razorpay payment gateway is not configured.",
            )

        payment = self.session.scalar(
            select(Payment).where(Payment.provider_order_id == payload.razorpay_order_id)
        )
        if payment is None:
            raise NotFoundError(code="PAYMENT_NOT_FOUND", message="Payment order not found.")
        if payment.user_id != user.id:
            raise ForbiddenError(
                code="FORBIDDEN",
                message="You cannot verify another user's payment.",
            )

        signed_payload = f"{payload.razorpay_order_id}|{payload.razorpay_payment_id}".encode()
        expected_signature = hmac.new(
            settings.razorpay_key_secret.encode("utf-8"),
            signed_payload,
            hashlib.sha256,
        ).hexdigest()

        if not hmac.compare_digest(expected_signature, payload.razorpay_signature):
            raise BadRequestError(
                code="INVALID_PAYMENT_SIGNATURE",
                message="Payment signature verification failed.",
            )

        return self._complete_paid_order(payment, payload.razorpay_payment_id)

    def handle_webhook(self, raw_body: bytes, signature: str | None) -> dict[str, str]:
        settings = get_settings()
        if not settings.razorpay_webhook_secret:
            raise BadRequestError(
                code="WEBHOOK_NOT_CONFIGURED",
                message="Razorpay webhook secret is not configured.",
            )
        if not signature:
            raise BadRequestError(
                code="MISSING_SIGNATURE",
                message="Missing X-Razorpay-Signature header.",
            )

        expected = hmac.new(
            settings.razorpay_webhook_secret.encode("utf-8"),
            raw_body,
            hashlib.sha256,
        ).hexdigest()
        if not hmac.compare_digest(expected, signature):
            raise BadRequestError(
                code="INVALID_WEBHOOK_SIGNATURE",
                message="Invalid webhook signature.",
            )

        event_payload = json.loads(raw_body.decode("utf-8"))
        event_type = event_payload.get("event")
        if event_type == "payment.captured":
            entity = event_payload.get("payload", {}).get("payment", {}).get("entity", {})
            order_id = entity.get("order_id")
            payment_id = entity.get("id")
            if order_id and payment_id:
                payment = self.session.scalar(
                    select(Payment).where(Payment.provider_order_id == order_id)
                )
                if payment is not None and payment.status != "paid":
                    self._complete_paid_order(payment, str(payment_id))

        return {"status": "ok"}
