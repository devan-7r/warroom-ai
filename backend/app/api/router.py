"""Versioned API router aggregating auth, task, and health endpoints."""

from fastapi import APIRouter

from app.api.v1 import auth, health, tasks

api_router = APIRouter(prefix="/api")
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(tasks.router)
