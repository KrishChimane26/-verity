
from datetime import datetime, timezone

from fastapi import FastAPI
from pydantic import BaseModel


APP_NAME = "Verity"
APP_VERSION = "0.3.0"


# Initialize FastAPI

app = FastAPI(
    title="Verity API",
    description=(
        "Evidence-first document intelligence "
        "and source conflict analysis API."
    ),
    version=APP_VERSION,
    docs_url="/api/docs",
    redoc_url="/api/redoc",
    openapi_url="/api/openapi.json",
)


# Health response model

class HealthResponse(BaseModel):
    status: str
    service: str
    version: str
    timestamp: datetime


# Root endpoint

@app.get("/", tags=["General"])
def root():
    return {
        "name": APP_NAME,
        "version": APP_VERSION,
        "message": "Welcome to the Verity API",
        "documentation": "/api/docs",
    }


# Health check endpoint

@app.get(
    "/api/health",
    response_model=HealthResponse,
    tags=["System"],
)
def health_check():
    return HealthResponse(
        status="healthy",
        service=APP_NAME,
        version=APP_VERSION,
        timestamp=datetime.now(timezone.utc),
    )


# Application information endpoint

@app.get("/api/info", tags=["System"])
def application_info():
    return {
        "name": APP_NAME,
        "version": APP_VERSION,
        "description": (
            "Evidence-first document intelligence"
        ),
        "supported_extensions": [
            "pdf",
            "docx",
            "pptx",
            "txt",
            "md",
        ],
        "features": {
            "backend_api": True,
            "authentication": False,
            "database": False,
            "document_upload": False,
            "text_extraction": False,
            "claim_extraction": False,
            "conflict_detection": False,
            "evidence_graph": False,
            "ai_assistant": False,
        },
    }


# ========================================
# DOCUMENT EXTRACTION API
# ========================================

from app.extraction_api import router as extraction_router

app.include_router(extraction_router)


# ========================================
# DOCUMENT PREVIEW API
# ========================================

from app.preview_api import router as preview_router

app.include_router(preview_router)


# Authenticated AI claims API
from app.claims_api import router as claims_router
app.include_router(claims_router)
