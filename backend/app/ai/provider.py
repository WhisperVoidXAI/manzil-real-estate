"""LLM providers. ``OpenAICompatible`` talks to any OpenAI-style chat API; ``None`` means the local engine."""

import json
import logging
import re

import httpx

from ..config import Settings, get_settings

log = logging.getLogger(__name__)


class LLMError(RuntimeError):
    pass


class OpenAICompatible:
    name = "openai"

    def __init__(self, api_key: str, base_url: str, model: str, timeout: float = 60.0):
        self.model = model
        self.client = httpx.Client(
            base_url=base_url.rstrip("/"), timeout=timeout, headers={"Authorization": f"Bearer {api_key}"}
        )

    def chat(self, messages: list[dict], *, json_mode: bool = False, temperature: float = 0.3) -> str:
        body: dict = {"model": self.model, "messages": messages, "temperature": temperature}
        if json_mode:
            body["response_format"] = {"type": "json_object"}
        try:
            response = self.client.post("/chat/completions", json=body)
            response.raise_for_status()
            return response.json()["choices"][0]["message"]["content"]
        except (httpx.HTTPError, KeyError, IndexError) as exc:
            raise LLMError(f"LLM request failed: {exc}") from exc

    def chat_json(self, messages: list[dict]) -> dict:
        return extract_json(self.chat(messages, json_mode=True))


def extract_json(text: str) -> dict:
    """Parse a JSON object from a model reply, tolerating ``` fences and leading prose."""
    fenced = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", text, re.S)
    candidate = fenced.group(1) if fenced else text[text.find("{") : text.rfind("}") + 1]
    try:
        return json.loads(candidate)
    except json.JSONDecodeError as exc:
        raise LLMError("Model did not return valid JSON") from exc


def get_llm(settings: Settings | None = None) -> OpenAICompatible | None:
    settings = settings or get_settings()
    if settings.ai_provider == "mock" or (settings.ai_provider == "auto" and not settings.openai_api_key):
        return None
    if not settings.openai_api_key:
        log.warning("AI provider is 'openai' but OPENAI_API_KEY is not set; using the local engine")
        return None
    return OpenAICompatible(settings.openai_api_key, settings.openai_base_url, settings.openai_model)
