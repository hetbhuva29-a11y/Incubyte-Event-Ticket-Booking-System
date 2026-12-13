import uuid

from pydantic import BaseModel, Field


class PaymentConfigResponse(BaseModel):
    razorpay_enabled: bool
    key_id: str | None = None
    currency: str


class CreateOrderRequest(BaseModel):
    event_id: uuid.UUID
    quantity: int = Field(ge=1, le=100)


class CreateOrderResponse(BaseModel):
    payment_id: uuid.UUID
    order_id: str
    amount_paise: int
    currency: str
    key_id: str
    event_name: str


class VerifyPaymentRequest(BaseModel):
    razorpay_order_id: str = Field(min_length=4, max_length=128)
    razorpay_payment_id: str = Field(min_length=4, max_length=128)
    razorpay_signature: str = Field(min_length=16, max_length=256)
