"""عميل بسيط للتواصل مع DeepSeek API (متوافق مع واجهة OpenAI)."""
from __future__ import annotations

import os
import httpx

DEEPSEEK_BASE_URL = "https://api.deepseek.com/v1"


class DeepSeekClient:
    def __init__(self, api_key: str | None = None, model: str | None = None):
        self.api_key = api_key or os.getenv("DEEPSEEK_API_KEY", "")
        self.model = model or os.getenv("DEEPSEEK_MODEL", "deepseek-v4-flash")
        if not self.api_key:
            raise RuntimeError("DEEPSEEK_API_KEY غير موجود")

    async def chat(self, messages: list[dict], temperature: float = 0.7) -> str:
        """يرسل محادثة ويعيد رد النموذج كنص."""
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }
        payload = {
            "model": self.model,
            "messages": messages,
            "temperature": temperature,
            "stream": False,
        }
        async with httpx.AsyncClient(timeout=60) as client:
            resp = await client.post(
                f"{DEEPSEEK_BASE_URL}/chat/completions",
                headers=headers,
                json=payload,
            )
            resp.raise_for_status()
            data = resp.json()
            return data["choices"][0]["message"]["content"].strip()
