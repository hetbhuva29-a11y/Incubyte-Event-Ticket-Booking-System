import hashlib
import hmac
import json
from datetime import UTC, datetime, timedelta
from unittest.mock import MagicMock, patch

from app.core.config import get_settings


def _setup_event(client, admin_headers, price: str = "50.00", capacity: int = 10) -> dict:
    resp = client.post(
        "/api/events",
        json={
            "event_code": "PAY-001",
            "name": "Paid Concert",
            "venue": "Arena",
            "category": "Music",
            "starts_at": (datetime.now(UTC) + timedelta(days=10)).isoformat(),
            "ticket_price": price,
            "capacity": capacity,
        },
        headers=admin_headers,
    )
    assert resp.status_code == 201
    return resp.json()


def test_razorpay_order_verify_and_idempotency(
    client, monkeypatch, admin_headers, customer_headers
) -> None:
    monkeypatch.setenv("RAZORPAY_KEY_ID", "rzp_test_unit_key")
    monkeypatch.setenv("RAZORPAY_KEY_SECRET", "unit_test_secret_value")
    get_settings.cache_clear()

    event = _setup_event(client, admin_headers, price="50.00", capacity=10)

    cfg = client.get("/api/payments/config")
    assert cfg.status_code == 200
    assert cfg.json()["razorpay_enabled"] is True
    assert cfg.json()["key_id"] == "rzp_test_unit_key"

    mock_resp = MagicMock()
    mock_resp.json.return_value = {"id": "order_test_12345", "amount": 10000, "currency": "INR"}
    mock_resp.raise_for_status.return_value = None

    with patch("app.services.payment_service.httpx.post", return_value=mock_resp) as mock_post:
        order_resp = client.post(
            "/api/payments/razorpay/order",
            json={"event_id": event["id"], "quantity": 2},
            headers=customer_headers,
        )
        assert order_resp.status_code == 201
        assert order_resp.json()["order_id"] == "order_test_12345"
        assert order_resp.json()["amount_paise"] == 10000
        mock_post.assert_called_once()

    # Invalid signature must be rejected without touching inventory
    bad_sig = client.post(
        "/api/payments/razorpay/verify",
        json={
            "razorpay_order_id": "order_test_12345",
            "razorpay_payment_id": "pay_test_999",
            "razorpay_signature": "0" * 64,
        },
        headers=customer_headers,
    )
    assert bad_sig.status_code == 400
    assert bad_sig.json()["error"]["code"] == "INVALID_PAYMENT_SIGNATURE"
    assert client.get(f"/api/events/{event['id']}").json()["available_seats"] == 10

    # Valid HMAC-SHA256 signature creates booking and decrements seats
    valid_sig = hmac.new(
        b"unit_test_secret_value",
        b"order_test_12345|pay_test_999",
        hashlib.sha256,
    ).hexdigest()

    verify_resp = client.post(
        "/api/payments/razorpay/verify",
        json={
            "razorpay_order_id": "order_test_12345",
            "razorpay_payment_id": "pay_test_999",
            "razorpay_signature": valid_sig,
        },
        headers=customer_headers,
    )
    assert verify_resp.status_code == 201
    booking = verify_resp.json()
    assert booking["status"] == "confirmed"
    assert booking["total_price"] == "100.00"
    assert client.get(f"/api/events/{event['id']}").json()["available_seats"] == 8

    # Replaying verify is idempotent and does not double-decrement seats
    replay = client.post(
        "/api/payments/razorpay/verify",
        json={
            "razorpay_order_id": "order_test_12345",
            "razorpay_payment_id": "pay_test_999",
            "razorpay_signature": valid_sig,
        },
        headers=customer_headers,
    )
    assert replay.status_code == 201
    assert replay.json()["id"] == booking["id"]
    assert client.get(f"/api/events/{event['id']}").json()["available_seats"] == 8


def test_razorpay_webhook_signature_and_reconciliation(
    client, monkeypatch, admin_headers, customer_headers
) -> None:
    monkeypatch.setenv("RAZORPAY_KEY_ID", "rzp_test_unit_key")
    monkeypatch.setenv("RAZORPAY_KEY_SECRET", "unit_test_secret_value")
    monkeypatch.setenv("RAZORPAY_WEBHOOK_SECRET", "whsec_unit_secret")
    get_settings.cache_clear()

    event = _setup_event(client, admin_headers, price="25.00", capacity=5)

    mock_resp = MagicMock()
    mock_resp.json.return_value = {"id": "order_wh_001", "amount": 2500, "currency": "INR"}
    mock_resp.raise_for_status.return_value = None

    with patch("app.services.payment_service.httpx.post", return_value=mock_resp):
        client.post(
            "/api/payments/razorpay/order",
            json={"event_id": event["id"], "quantity": 1},
            headers=customer_headers,
        )

    webhook_body = json.dumps(
        {
            "event": "payment.captured",
            "payload": {"payment": {"entity": {"id": "pay_wh_001", "order_id": "order_wh_001"}}},
        }
    ).encode("utf-8")

    # Reject invalid webhook signature
    bad_wh = client.post(
        "/api/payments/razorpay/webhook",
        content=webhook_body,
        headers={"X-Razorpay-Signature": "bad_sig"},
    )
    assert bad_wh.status_code == 400

    # Valid webhook reconciles booking
    good_sig = hmac.new(b"whsec_unit_secret", webhook_body, hashlib.sha256).hexdigest()
    good_wh = client.post(
        "/api/payments/razorpay/webhook",
        content=webhook_body,
        headers={"X-Razorpay-Signature": good_sig},
    )
    assert good_wh.status_code == 200
    assert client.get(f"/api/events/{event['id']}").json()["available_seats"] == 4
