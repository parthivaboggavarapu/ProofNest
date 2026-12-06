"""OpenRouter LLM integration client with retry, vision support, and defensive parsing."""

import json
import re
import time
from typing import Dict, Any, List, Optional
import httpx
from app.config import settings
from app.utils.security import redact_secrets


class OpenRouterService:
    """Client for OpenRouter API completions and structured document extraction."""

    def __init__(self):
        self.model = (settings.OPENROUTER_MODEL or "").strip() or "meta-llama/llama-3.3-70b-instruct:free"
        self.base_url = (settings.OPENROUTER_BASE_URL or "https://openrouter.ai/api/v1").rstrip("/")
        self.timeout = settings.OPENROUTER_TIMEOUT_SECONDS
        self.max_retries = settings.OPENROUTER_MAX_RETRIES

    @staticmethod
    def is_valid_api_key(api_key: Optional[str]) -> bool:
        """Checks if a request-scoped API key is a non-placeholder key."""
        if not api_key or not isinstance(api_key, str):
            return False
        clean = api_key.strip()
        if clean.startswith("your_") or "placeholder" in clean.lower() or len(clean) < 15:
            return False
        return True

    def is_configured(self, api_key: Optional[str] = None) -> bool:
        """Checks if a request-scoped user API key is valid. Never falls back to a shared key."""
        return self.is_valid_api_key(api_key)

    @staticmethod
    def _get_headers(api_key: str) -> Dict[str, str]:
        return {
            "Authorization": f"Bearer {api_key.strip()}",
            "HTTP-Referer": "https://proofnest.app",
            "X-Title": "ProofNest AI Service",
            "Content-Type": "application/json"
        }

    def generate_chat_completion(
        self,
        messages: List[Dict[str, Any]],
        temperature: float = 0.1,
        max_tokens: int = 1200,
        response_format: Optional[Dict[str, str]] = None,
        api_key: Optional[str] = None,
        timeout_seconds: Optional[float] = None,
        max_retries: Optional[int] = None,
        allow_fallback: bool = True,
    ) -> Dict[str, Any]:
        """
        Calls OpenRouter chat completions with controlled exponential retry logic
        using an explicit request-scoped api_key (concurrency-safe, no shared fallback).
        """
        if not self.is_valid_api_key(api_key):
            return {
                "success": False,
                "content": None,
                "error": "User OpenRouter API key is not configured."
            }

        headers = self._get_headers(api_key)
        models_to_try = [self.model]
        if allow_fallback and self.model != "openrouter/auto":
            models_to_try.append("openrouter/auto")

        effective_timeout = timeout_seconds if timeout_seconds is not None else self.timeout
        effective_retries = max_retries if max_retries is not None else self.max_retries

        last_error = ""
        for model_name in models_to_try:
            payload: Dict[str, Any] = {
                "model": model_name,
                "messages": messages,
                "temperature": temperature,
                "max_tokens": max_tokens
            }
            if response_format:
                payload["response_format"] = response_format

            backoff_delay = 1.0
            for attempt in range(1, effective_retries + 1):
                try:
                    with httpx.Client(timeout=effective_timeout) as client:
                        response = client.post(
                            f"{self.base_url}/chat/completions",
                            headers=headers,
                            json=payload
                        )

                    if response.status_code == 200:
                        data = response.json()
                        choices = data.get("choices", [])
                        if not choices:
                            return {"success": False, "content": None, "error": "OpenRouter returned an empty choices array."}

                        choice = choices[0]
                        message = choice.get("message", {})
                        content = message.get("content")

                        # Handle reasoning models where output may reside in reasoning if token limit hit
                        if not content and "reasoning" in message:
                            content = message["reasoning"]

                        return {
                            "success": True,
                            "content": content,
                            "model_used": model_name,
                            "raw_response": data,
                            "error": None
                        }

                    if response.status_code in (401, 403):
                        return {
                            "success": False,
                            "content": None,
                            "error": f"OpenRouter rejected the API key (HTTP {response.status_code})."
                        }

                    if response.status_code == 402:
                        return {
                            "success": False,
                            "content": None,
                            "error": "OpenRouter insufficient credit or payment required (HTTP 402)."
                        }

                    if response.status_code == 404:
                        last_error = f"OpenRouter model '{model_name}' is not found or unavailable (HTTP 404)."
                        break

                    if response.status_code == 429:
                        last_error = f"OpenRouter rate limit reached (HTTP 429). Attempt {attempt}/{self.max_retries}."
                        if attempt < self.max_retries:
                            time.sleep(backoff_delay)
                            backoff_delay *= 2
                        continue

                    error_body = redact_secrets(response.text[:250])
                    last_error = f"OpenRouter returned HTTP {response.status_code}: {error_body}"
                    if attempt < self.max_retries:
                        time.sleep(backoff_delay)
                        backoff_delay *= 2

                except httpx.TimeoutException:
                    last_error = f"OpenRouter request timed out after {self.timeout}s (attempt {attempt}/{self.max_retries})."
                    if attempt < self.max_retries:
                        time.sleep(backoff_delay)
                        backoff_delay *= 2
                except Exception as exc:
                    last_error = f"Network or connection error calling OpenRouter: {redact_secrets(str(exc))}"
                    if attempt < self.max_retries:
                        time.sleep(backoff_delay)
                        backoff_delay *= 2

        return {
            "success": False,
            "content": None,
            "error": last_error
        }

    @staticmethod
    def extract_json_from_response(text: Optional[str]) -> Optional[Dict[str, Any]]:
        """Extracts and parses JSON object even if enclosed in markdown code fences."""
        if not text:
            return None

        # Clean markdown code blocks
        cleaned = text.strip()
        markdown_match = re.search(r"```(?:json)?\s*([\s\S]*?)\s*```", cleaned)
        if markdown_match:
            cleaned = markdown_match.group(1).strip()

        # Find enclosing braces
        start = cleaned.find("{")
        end = cleaned.rfind("}")
        if start != -1 and end != -1 and end > start:
            cleaned = cleaned[start:end + 1]

        try:
            return json.loads(cleaned)
        except json.JSONDecodeError:
            return None


openrouter_service = OpenRouterService()
