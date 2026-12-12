from fastapi import APIRouter, Depends

from app.core.redis import get_redis
from app.services.air_quality import fetch_behbahan_air

router = APIRouter(prefix="/air-quality", tags=["air-quality"])


@router.get("/behbahan")
async def behbahan_air(redis=Depends(get_redis)) -> dict:
    return {"data": await fetch_behbahan_air(redis)}
