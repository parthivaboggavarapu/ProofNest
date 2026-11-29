"""Tests for application health check and service metadata."""

import pytest
from app.config import settings


def test_health_endpoint(client):
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["service"] == "proofnest-ai-service"
    assert data["version"] == "1.0.0"
    assert "environment" in data
    assert "tesseract_available" in data
    assert "embedding_provider" in data
    assert "openrouter_configured" in data


def test_cors_headers(client):
    response = client.options(
        "/health",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET"
        }
    )
    # Status code 200 for allowed origin
    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == "http://localhost:5173"
