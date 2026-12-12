import os
import re
import time
from typing import Any

import requests
from dotenv import load_dotenv
from langchain.chat_models import init_chat_model
from langchain_core.tools import tool

load_dotenv()

ADZUNA_BASE_URL = "https://api.adzuna.com/v1/api/jobs"
REQUEST_TIMEOUT_SECONDS = 15
MAX_RETRIES = 2

_IN_HINTS = {
    "india",
    "in",
    "bangalore",
    "bengaluru",
    "mumbai",
    "delhi",
    "new delhi",
    "hyderabad",
    "pune",
    "chennai",
    "kolkata",
    "gurgaon",
    "gurugram",
    "noida",
    "ahmedabad",
}
_US_HINTS = {
    "us",
    "usa",
    "united states",
    "texas",
    "austin",
    "dallas",
    "houston",
    "new york",
    "nyc",
    "san francisco",
    "sf",
    "seattle",
    "chicago",
    "boston",
    "california",
    "los angeles",
    "la",
    "denver",
    "atlanta",
    "miami",
}
_US_STATE_RE = re.compile(r",\s*(al|ak|az|ar|ca|co|ct|de|fl|ga|hi|id|il|in|ia|ks|ky|la|me|md|ma|mi|mn|ms|mo|mt|ne|nv|nh|nj|nm|ny|nc|nd|oh|ok|or|pa|ri|sc|sd|tn|tx|ut|vt|va|wa|wv|wi|wy)\b", re.I)

_API_FAILURES: list[str] = []


def pop_api_failures() -> list[str]:
    """Return and clear any API failure messages logged during tool calls."""
    failures = list(_API_FAILURES)
    _API_FAILURES.clear()
    return failures


def get_llm():
    """Return provider-agnostic chat model configured via LLM_MODEL in .env."""
    model_name = os.getenv("LLM_MODEL", "nvidia:meta/llama-3.3-70b-instruct").strip()
    provider = os.getenv("LLM_PROVIDER", "").strip() or None
    if ":" not in model_name and not provider and os.getenv("NVIDIA_API_KEY"):
        provider = "nvidia"
    return init_chat_model(model_name, model_provider=provider)


def infer_country(location: str) -> str | None:
    """Infer Adzuna country code ('in' or 'us') from location, or None if unclear."""
    loc = (location or "").strip().lower()
    if not loc:
        return None
    if _US_STATE_RE.search(loc):
        return "us"
    tokens = {t.strip(".,") for t in loc.split()}
    if loc in _IN_HINTS or tokens & _IN_HINTS:
        return "in"
    if loc in _US_HINTS or tokens & _US_HINTS:
        return "us"
    return None


def _normalize_text(text: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9\s]", " ", (text or "").lower())).strip()


def _normalize_posting(raw: dict[str, Any], country: str) -> dict[str, Any]:
    company = (raw.get("company") or {}).get("display_name") or "not stated"
    location = (raw.get("location") or {}).get("display_name") or "not stated"
    return {
        "id": str(raw.get("id", "")),
        "title": (raw.get("title") or "not stated").strip(),
        "company": company.strip(),
        "location": location.strip(),
        "created": raw.get("created") or "",
        "salary_min": raw.get("salary_min"),
        "salary_max": raw.get("salary_max"),
        "salary_is_predicted": raw.get("salary_is_predicted", 0),
        "description": (raw.get("description") or "").strip(),
        "redirect_url": raw.get("redirect_url") or "",
        "country": country,
    }


def dedupe_postings(postings: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Deduplicate postings on (normalised title, company, location)."""
    seen: set[tuple[str, str, str]] = set()
    unique: list[dict[str, Any]] = []
    for p in postings:
        key = (
            _normalize_text(p.get("title", "")),
            _normalize_text(p.get("company", "")),
            _normalize_text(p.get("location", "")),
        )
        if key not in seen:
            seen.add(key)
            unique.append(p)
    return unique


def is_relevant(posting: dict[str, Any], role: str) -> bool:
    """Return True if at least 50% of role words appear in the posting title."""
    role_words = _normalize_text(role).split()
    if not role_words:
        return True
    title_words = set(_normalize_text(posting.get("title", "")).split())
    matched = sum(1 for w in role_words if w in title_words)
    return (matched / len(role_words)) >= 0.5


def _fetch_page_with_retry(url: str, params: dict[str, Any]) -> dict[str, Any] | None:
    """GET a single Adzuna search page with 15s timeout and 2x backoff retry."""
    for attempt in range(MAX_RETRIES + 1):
        try:
            resp = requests.get(url, params=params, timeout=REQUEST_TIMEOUT_SECONDS)
            if resp.status_code == 429 or resp.status_code >= 500:
                raise requests.HTTPError(f"HTTP {resp.status_code}", response=resp)
            resp.raise_for_status()
            return resp.json()
        except requests.RequestException as exc:
            if attempt < MAX_RETRIES:
                time.sleep(1 * (2**attempt))
                continue
            status = getattr(getattr(exc, "response", None), "status_code", None)
            detail = f"HTTP {status}" if status else type(exc).__name__
            _API_FAILURES.append(f"Adzuna API failed ({url}): {detail}")
            return None
    return None


@tool
def search_adzuna_jobs(
    what: str,
    where: str,
    country: str = "us",
    max_days_old: int = 30,
    target_count: int = 50,
) -> list[dict[str, Any]]:
    """Search Adzuna jobs endpoint (max 50/page) up to target_count. Returns [] on failure."""
    app_id = os.getenv("ADZUNA_ID", "").strip()
    app_key = os.getenv("ADZUNA_KEY", "").strip()
    if not app_id or not app_key:
        _API_FAILURES.append("Missing ADZUNA_ID or ADZUNA_KEY in environment.")
        return []

    country_code = country.lower() if country.lower() in {"in", "us"} else "us"
    collected: list[dict[str, Any]] = []
    page = 1

    while len(collected) < target_count:
        per_page = min(50, target_count - len(collected))
        url = f"{ADZUNA_BASE_URL}/{country_code}/search/{page}"
        params: dict[str, Any] = {
            "app_id": app_id,
            "app_key": app_key,
            "what": what,
            "max_days_old": max_days_old,
            "results_per_page": per_page,
            "content-type": "application/json",
        }
        if where:
            params["where"] = where

        data = _fetch_page_with_retry(url, params)
        if data is None:
            return collected if collected else []

        results = data.get("results") or []
        if not results:
            break

        collected.extend(_normalize_posting(item, country_code) for item in results)
        if len(results) < per_page:
            break
        page += 1

    return collected[:target_count]
