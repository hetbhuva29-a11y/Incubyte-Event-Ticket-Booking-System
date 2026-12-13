from app.api.v1.routes import auth, bookings, events
from fastapi import APIRouter

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(events.router)
api_router.include_router(bookings.router)
