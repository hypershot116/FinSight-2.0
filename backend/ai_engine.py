import re
import requests


def _sanitize_error_text(raw: str) -> str:
    return re.sub(r"([?&]key=)[^&\s\"']+", r"\1[REDACTED]", raw)[:300]


def call_llm(provider: str, key: str, prompt: str, json_mode: bool = False):
    provider = (provider or "").strip().lower()
    clean_key = (key or "").strip()
    if not clean_key:
        raise ValueError("API key is required.")

    try:
        if provider == "groq":
            url = "https://api.groq.com/openai/v1/chat/completions"
            headers = {"Authorization": f"Bearer {clean_key}", "Content-Type": "application/json"}
            payload = {
                "model": "llama-3.3-70b-versatile",
                "messages": [{"role": "user", "content": prompt}],
                "temperature": 0.1,
            }
            if json_mode:
                payload["response_format"] = {"type": "json_object"}
            r = requests.post(url, headers=headers, json=payload, timeout=15)
            r.raise_for_status()
            return r.json()["choices"][0]["message"]["content"]

        elif provider == "openai":
            url = "https://api.openai.com/v1/chat/completions"
            headers = {"Authorization": f"Bearer {clean_key}", "Content-Type": "application/json"}
            payload = {
                "model": "gpt-4o-mini",
                "messages": [{"role": "user", "content": prompt}],
                "temperature": 0.1,
            }
            if json_mode:
                payload["response_format"] = {"type": "json_object"}
            r = requests.post(url, headers=headers, json=payload, timeout=15)
            r.raise_for_status()
            return r.json()["choices"][0]["message"]["content"]

        elif provider == "gemini":
            url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={clean_key}"
            payload = {"contents": [{"parts": [{"text": prompt}]}]}
            if json_mode:
                payload["generationConfig"] = {"responseMimeType": "application/json", "temperature": 0.1}
            r = requests.post(url, json=payload, headers={"Content-Type": "application/json"}, timeout=15)
            r.raise_for_status()
            return r.json()["candidates"][0]["content"]["parts"][0]["text"]

        elif provider == "anthropic":
            url = "https://api.anthropic.com/v1/messages"
            headers = {
                "x-api-key": clean_key,
                "anthropic-version": "2023-06-01",
                "Content-Type": "application/json",
            }
            if json_mode:
                prompt += "\n\nRespond ONLY with valid JSON. Do not include markdown."
            payload = {
                "model": "claude-3-5-haiku-latest",
                "max_tokens": 512,
                "messages": [{"role": "user", "content": prompt}],
            }
            r = requests.post(url, headers=headers, json=payload, timeout=15)
            r.raise_for_status()
            return r.json()["content"][0]["text"]

        else:
            raise ValueError(f"Unknown provider: {provider}")
    except requests.exceptions.RequestException as e:
        if e.response is not None:
            status_code = e.response.status_code
            detail = _sanitize_error_text(e.response.text)
            raise Exception(f"Provider returned HTTP {status_code}: {detail}")
        raise Exception(f"Upstream LLM connection failed: {_sanitize_error_text(str(e))}")
