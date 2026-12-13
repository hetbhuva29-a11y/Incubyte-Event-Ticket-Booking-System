from app.dependencies.auth import get_current_user
from app.dependencies.database import get_db
from app.models.user import User
from app.schemas.booking import BookingPublic
from app.schemas.payment import (
    CreateOrderRequest,
    CreateOrderResponse,
    PaymentConfigResponse,
    VerifyPaymentRequest,
)
from app.services.payment_service import PaymentService
from fastapi import APIRouter, Depends, Header, Request, status
from sqlalchemy.orm import Session

router = APIRouter(prefix="/payments", tags=["payments"])


@router.get(
    "/config",
    response_model=PaymentConfigResponse,
    status_code=status.HTTP_200_OK,
    summary="Get public payment gateway configuration",
)
def get_payment_config() -> PaymentConfigResponse:
    return PaymentService.get_config()


@router.post(
    "/razorpay/order",
    response_model=CreateOrderResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a Razorpay order for ticket booking",
)
def create_razorpay_order(
    payload: CreateOrderRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CreateOrderResponse:
    return PaymentService(db).create_order(
        event_id=payload.event_id,
        quantity=payload.quantity,
        user=current_user,
    )


@router.post(
    "/razorpay/verify",
    response_model=BookingPublic,
    status_code=status.HTTP_201_CREATED,
    summary="Verify Razorpay payment signature and issue confirmed booking",
)
def verify_razorpay_payment(
    payload: VerifyPaymentRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BookingPublic:
    return PaymentService(db).verify_payment(payload, current_user)


@router.post(
    "/razorpay/webhook",
    status_code=status.HTTP_200_OK,
    summary="Handle Razorpay webhook events with HMAC signature verification",
)
async def razorpay_webhook(
    request: Request,
    x_razorpay_signature: str | None = Header(default=None, alias="X-Razorpay-Signature"),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    raw_body = await request.body()
    return PaymentService(db).handle_webhook(raw_body, x_razorpay_signature)
