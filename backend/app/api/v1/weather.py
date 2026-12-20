from fastapi import APIRouter, Depends

from app.core.redis import get_redis
from app.services.weather import fetch_behbahan_weather

router = APIRouter(prefix="/weather", tags=["weather"])


@router.get("/behbahan")
async def behbahan_weather(redis=Depends(get_redis)) -> dict:
    return {"data": await fetch_behbahan_weather(redis)}
