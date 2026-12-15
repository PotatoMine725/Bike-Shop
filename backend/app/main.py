from fastapi import APIRouter, FastAPI

app = FastAPI(title="Bike Shop API", openapi_url="/api/openapi.json", docs_url="/api/docs")

api = APIRouter(prefix="/api")


@api.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


app.include_router(api)
