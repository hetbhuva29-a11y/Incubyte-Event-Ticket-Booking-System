from app.api.v1.routes import admin, auth, bookings, events, payments
from fastapi import APIRouter

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(events.router)
api_router.include_router(bookings.router)
api_router.include_router(admin.router)
api_router.include_router(payments.router)
