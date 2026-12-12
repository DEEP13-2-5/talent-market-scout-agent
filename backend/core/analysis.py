import json
import re
import statistics
from collections import Counter
from datetime import datetime, timedelta, timezone
from typing import Any

from langchain_core.messages import HumanMessage, SystemMessage

from core.tools import get_llm

USD_TO_INR = 85.0

SKILL_SYNONYMS = {
    "postgres": "PostgreSQL",
    "postgresql": "PostgreSQL",
    "sql": "SQL",
    "python": "Python",
    "py": "Python",
    "js": "JavaScript",
    "javascript": "JavaScript",
    "ts": "TypeScript",
    "typescript": "TypeScript",
    "k8s": "Kubernetes",
    "kubernetes": "Kubernetes",
    "aws": "AWS",
    "amazon web services": "AWS",
    "gcp": "GCP",
    "google cloud": "GCP",
    "powerbi": "Power BI",
    "power bi": "Power BI",
    "ms excel": "Excel",
    "excel": "Excel",
}


def _parse_created_within_days(created: str, days: int = 7) -> bool:
    if not created:
        return False
    try:
        dt = datetime.fromisoformat(created.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt >= (datetime.now(timezone.utc) - timedelta(days=days))
    except ValueError:
        return False


def _annualize_salary(midpoint: float, description: str, title: str, country: str) -> float:
    """Convert hourly (x2080) or monthly (x12) salary midpoint to annual."""
    text = f"{title} {description}".lower()
    if any(k in text for k in ("per hour", "/hr", "/hour", "hourly")) or midpoint < 500:
        return midpoint * 2080
    if any(k in text for k in ("per month", "/month", "/mo", "monthly")):
        return midpoint * 12
    if country == "us" and midpoint < 15000:
        return midpoint * 12
    if country == "in" and midpoint < 250000 and not any(k in text for k in ("annum", "annual", "lpa", "per year", "/yr")):
        return midpoint * 12
    return midpoint


def _convert_currency(amount: float, from_country: str, target_currency: str) -> float:
    src_currency = "INR" if from_country == "in" else "USD"
    if src_currency == target_currency:
        return amount
    if src_currency == "USD" and target_currency == "INR":
        return amount * USD_TO_INR
    if src_currency == "INR" and target_currency == "USD":
        return amount / USD_TO_INR
    return amount


def compute_demand_stats(postings: list[dict[str, Any]]) -> dict[str, Any]:
    """Compute posting count, % posted in last 7 days, and top 5 employers in Python."""
    total = len(postings)
    if total == 0:
        return {
            "relevant_count": 0,
            "pct_last_7_days": 0.0,
            "top_employers": [],
            "top_3_employer_share_pct": 0.0,
        }

    recent = sum(1 for p in postings if _parse_created_within_days(p.get("created", ""), 7))
    employer_counts = Counter(
        p["company"]
        for p in postings
        if p.get("company") and p["company"].strip().lower() != "not stated"
    )
    top_5 = [{"company": comp, "count": cnt} for comp, cnt in employer_counts.most_common(5)]
    top_3_count = sum(item["count"] for item in top_5[:3])

    return {
        "relevant_count": total,
        "pct_last_7_days": round((recent / total) * 100, 1),
        "top_employers": top_5,
        "top_3_employer_share_pct": round((top_3_count / total) * 100, 1),
    }


def compute_compensation_stats(postings: list[dict[str, Any]], target_currency: str = "USD") -> dict[str, Any]:
    """Compute disclosed pay %, median, and Q1-Q3 in one currency and annual period."""
    total = len(postings)
    annual_salaries: list[float] = []

    for p in postings:
        s_min = p.get("salary_min")
        s_max = p.get("salary_max")
        predicted = p.get("salary_is_predicted")
        if s_min is None or s_max is None:
            continue
        if str(predicted) == "1" or predicted == 1:
            continue
        try:
            low, high = float(s_min), float(s_max)
        except (TypeError, ValueError):
            continue
        if low <= 0 or high <= 0:
            continue

        midpoint = (low + high) / 2.0
        country = (p.get("country") or "us").lower()
        annual = _annualize_salary(midpoint, p.get("description", ""), p.get("title", ""), country)
        converted = _convert_currency(annual, country, target_currency)
        annual_salaries.append(round(converted, 2))

    disclosed_count = len(annual_salaries)
    pct_disclosing = round((disclosed_count / total) * 100, 1) if total > 0 else 0.0

    if disclosed_count < 5:
        return {
            "currency": target_currency,
            "period": "annual",
            "disclosed_count": disclosed_count,
            "pct_disclosing_pay": pct_disclosing,
            "median": None,
            "q1": None,
            "q3": None,
            "note": "insufficient pay data",
        }

    median_val = round(statistics.median(annual_salaries), 2)
    q1_val, _, q3_val = [round(x, 2) for x in statistics.quantiles(annual_salaries, n=4)]
    return {
        "currency": target_currency,
        "period": "annual",
        "disclosed_count": disclosed_count,
        "pct_disclosing_pay": pct_disclosing,
        "median": median_val,
        "q1": q1_val,
        "q3": q3_val,
        "note": None,
    }


def _extract_skills_chunk(chunk: list[dict[str, Any]]) -> dict[str, list[str]]:
    """Ask LLM to extract skills per posting from snippet text only."""
    items = [
        {"id": p.get("id", str(idx)), "title": p.get("title", ""), "snippet": p.get("description", "")}
        for idx, p in enumerate(chunk)
    ]
    prompt = (
        "Extract technical and domain skills explicitly mentioned in each job posting below. "
        "Use only the text provided; write 'not stated' if missing. "
        "Return ONLY a JSON object mapping each posting id to a list of skill strings.\n"
        f"{json.dumps(items)}"
    )
    llm = get_llm()
    resp = llm.invoke(
        [
            SystemMessage(content="Return only valid JSON mapping id -> list of skill strings."),
            HumanMessage(content=prompt),
        ]
    )
    text = str(resp.content).strip().strip("`").removeprefix("json").strip()
    parsed = json.loads(text)
    if not isinstance(parsed, dict):
        return {}
    return {
        str(k): [str(s).strip() for s in v if isinstance(s, str) and s.strip() and s.strip().lower() != "not stated"]
        for k, v in parsed.items()
        if isinstance(v, list)
    }


def _normalize_skill_variants(raw_skills: set[str]) -> dict[str, str]:
    """Merge variant skill names (e.g. Postgres/PostgreSQL) via LLM + canonical fallback."""
    mapping = {s: SKILL_SYNONYMS.get(re.sub(r"\s+", " ", s.lower().strip()), s.strip()) for s in raw_skills}
    if len(raw_skills) <= 1:
        return mapping

    try:
        llm = get_llm()
        prompt = (
            "Normalize and merge equivalent skill variants (e.g., Postgres and PostgreSQL -> PostgreSQL). "
            "Use only the text provided; write 'not stated' if missing. "
            "Return ONLY a JSON object mapping each input skill to its canonical name.\n"
            f"{json.dumps(sorted(raw_skills))}"
        )
        resp = llm.invoke(
            [
                SystemMessage(content="Return only a JSON object mapping input string -> canonical string."),
                HumanMessage(content=prompt),
            ]
        )
        text = str(resp.content).strip().strip("`").removeprefix("json").strip()
        parsed = json.loads(text)
        if isinstance(parsed, dict):
            for raw, canon in parsed.items():
                if isinstance(raw, str) and isinstance(canon, str) and canon.strip():
                    mapping[raw] = canon.strip()
    except Exception:
        pass
    return mapping


def extract_and_count_skills(postings: list[dict[str, Any]], batch_size: int = 100) -> tuple[list[dict[str, Any]], list[str]]:
    """Extract skills in batches of 100 (for >200 postings), normalize, and count once per posting."""
    errors: list[str] = []
    per_posting_raw: list[list[str]] = []

    # Sequential batching in chunks of 100 (when >200 postings, splits into batches of 100).
    batches = [postings[i : i + batch_size] for i in range(0, len(postings), batch_size)]
    for batch_idx, batch in enumerate(batches):
        # Sub-chunk to 25 postings per LLM prompt so snippet payloads stay compact.
        for sub_start in range(0, len(batch), 25):
            sub_chunk = batch[sub_start : sub_start + 25]
            try:
                extracted = _extract_skills_chunk(sub_chunk)
                for idx, p in enumerate(sub_chunk):
                    pid = str(p.get("id", str(idx)))
                    per_posting_raw.append(extracted.get(pid, []))
            except Exception as exc:
                errors.append(f"Skill extraction failed in batch {batch_idx + 1}: {exc}")
                per_posting_raw.extend([] for _ in sub_chunk)

    all_raw = {s for skills in per_posting_raw for s in skills}
    norm_map = _normalize_skill_variants(all_raw) if all_raw else {}

    counts: Counter[str] = Counter()
    for skills in per_posting_raw:
        unique_for_posting = {norm_map.get(s, s) for s in skills if norm_map.get(s, s)}
        counts.update(unique_for_posting)

    total = len(postings)
    top_10 = [
        {
            "skill": skill,
            "count": cnt,
            "share_pct": round((cnt / total) * 100, 1) if total > 0 else 0.0,
        }
        for skill, cnt in counts.most_common(10)
    ]
    return top_10, errors


def analyse_postings(postings: list[dict[str, Any]], target_currency: str = "USD") -> tuple[dict[str, Any], list[str]]:
    """Run full Stage 3 analysis: Python demand/salary stats + batched LLM skills."""
    demand = compute_demand_stats(postings)
    compensation = compute_compensation_stats(postings, target_currency=target_currency)
    top_skills, skill_errors = extract_and_count_skills(postings, batch_size=100)

    analysis = {
        **demand,
        "compensation": compensation,
        "top_skills": top_skills,
        "skills_from_snippets": True,
        "skills_note": "Descriptions are truncated snippets, so skills are partial.",
    }
    return analysis, skill_errors
