import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Literal

from langchain_core.messages import HumanMessage, SystemMessage
from pydantic import BaseModel

from core.schemas import Brief, Insight, JobCard, Outlook, Recommendations, RunNotes
from core.tools import get_llm

ConfidenceLevel = Literal["High", "Medium", "Low"]
OutlookLabel = Literal["Favourable", "Competitive", "Hard to fill"]


class _BriefDraft(BaseModel):
    """LLM-authored wording fields only; all numbers and tags are set by Python."""

    summary: str
    demand_insight: str
    salary_insight: str
    skills_insight: str
    outlook_reason: str


def _downgrade(level: ConfidenceLevel) -> ConfidenceLevel:
    if level == "High":
        return "Medium"
    return "Low"


def compute_confidence_tags(analysis: dict[str, Any]) -> dict[str, ConfidenceLevel]:
    """Compute High/Medium/Low confidence tags in Python (never by the LLM)."""
    n_postings = int(analysis.get("relevant_count", 0))
    comp = analysis.get("compensation") or {}
    n_salary = int(comp.get("disclosed_count", 0))

    # Volume / skills thresholds: High >= 30, Medium 10-29, Low < 10
    if n_postings >= 30:
        vol_conf: ConfidenceLevel = "High"
    elif n_postings >= 10:
        vol_conf = "Medium"
    else:
        vol_conf = "Low"

    skills_conf: ConfidenceLevel = vol_conf
    if analysis.get("skills_from_snippets", True):
        skills_conf = _downgrade(skills_conf)

    # Salary thresholds: High >= 20, Medium 8-19, Low < 8
    if n_salary >= 20:
        sal_conf: ConfidenceLevel = "High"
    elif n_salary >= 8:
        sal_conf = "Medium"
    else:
        sal_conf = "Low"

    q1 = comp.get("q1")
    q3 = comp.get("q3")
    if q1 and q3 and q1 > 0 and q3 > 2 * q1:
        sal_conf = _downgrade(sal_conf)

    return {
        "demand": vol_conf,
        "salary": sal_conf,
        "skills": skills_conf,
    }


def compute_hiring_outlook(analysis: dict[str, Any]) -> OutlookLabel:
    """
    Demand-side heuristic for hiring outlook (not a candidate-supply measure).

    Rules:
    - Favourable: >= 25 relevant postings, top-3 employer share < 50%, and >= 20% posted in last 7 days
      (indicates broad, active demand across multiple employers).
    - Hard to fill: < 15 relevant postings, or top-3 employer share >= 65%, or < 15% posted in last 7 days
      (indicates thin, concentrated, or stale market demand).
    - Competitive: all intermediate cases.
    """
    n_postings = int(analysis.get("relevant_count", 0))
    top3_share = float(analysis.get("top_3_employer_share_pct", 0.0))
    pct_7d = float(analysis.get("pct_last_7_days", 0.0))

    if n_postings >= 25 and top3_share < 50.0 and pct_7d >= 20.0:
        return "Favourable"
    if n_postings < 15 or top3_share >= 65.0 or pct_7d < 15.0:
        return "Hard to fill"
    return "Competitive"


def _format_salary_band(comp: dict[str, Any]) -> str:
    if comp.get("median") is None:
        return "insufficient pay data"
    curr = comp.get("currency", "USD")
    return f"{curr} {comp['q1']:,.0f} - {comp['q3']:,.0f} annual (median {curr} {comp['median']:,.0f})"


def _fallback_draft(role: str, location: str, analysis: dict[str, Any], outlook_label: OutlookLabel) -> _BriefDraft:
    n = analysis.get("relevant_count", 0)
    pct_7d = analysis.get("pct_last_7_days", 0.0)
    comp = analysis.get("compensation") or {}
    skills = [s["skill"] for s in (analysis.get("top_skills") or [])[:5]]
    sal_text = (
        f"Disclosed pay covers {comp.get('pct_disclosing_pay', 0.0)}% of postings; "
        f"band is {_format_salary_band(comp)}."
    )
    skills_text = (
        f"Top snippet skills: {', '.join(skills)} (partial, from snippets only)."
        if skills
        else "Top skills: not stated in available snippets."
    )
    return _BriefDraft(
        summary=(
            f"Found {n} relevant postings for {role} in {location}, with {pct_7d}% posted in the last 7 days. "
            f"Pay disclosure stands at {comp.get('pct_disclosing_pay', 0.0)}%, and hiring outlook is {outlook_label}."
        ),
        demand_insight=f"{n} relevant postings found; {pct_7d}% were posted in the last 7 days.",
        salary_insight=sal_text,
        skills_insight=skills_text,
        outlook_reason=(
            f"Demand-side heuristic based on {n} postings, {analysis.get('top_3_employer_share_pct', 0.0)}% "
            f"top-3 employer share, and {pct_7d}% 7-day freshness."
        ),
    )


class _JobCardWording(BaseModel):
    id: str
    tech_required: list[str]
    why_apply: str


class _JobCardList(BaseModel):
    cards: list[_JobCardWording]


def _days_ago(created: str) -> int | None:
    if not created:
        return None
    try:
        dt = datetime.fromisoformat(created.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return max(0, (datetime.now(timezone.utc) - dt).days)
    except ValueError:
        return None


def _disclosed_salary_text(p: dict[str, Any]) -> str | None:
    s_min = p.get("salary_min")
    s_max = p.get("salary_max")
    if s_min is None or s_max is None or str(p.get("salary_is_predicted")) == "1":
        return None
    try:
        low, high = float(s_min), float(s_max)
    except (TypeError, ValueError):
        return None
    if low <= 0 or high <= 0:
        return None
    curr = "INR" if (p.get("country") or "").lower() == "in" else "USD"
    return f"{curr} {low:,.0f} - {high:,.0f}"


def build_job_cards(postings: list[dict[str, Any]]) -> list[JobCard]:
    """Build up to 10 most recent JobCards using Python metadata + LLM snippet wording."""
    if not postings:
        return []

    recent = sorted(postings, key=lambda p: p.get("created") or "", reverse=True)[:10]
    items = [
        {"id": str(p.get("id", i)), "title": p.get("title", ""), "snippet": p.get("description", "")}
        for i, p in enumerate(recent)
    ]
    prompt = (
        "For each job posting below, extract tech_required (list of technologies mentioned, or ['not stated']) "
        "and why_apply (one concise line from the snippet only). "
        "Use only the text provided; write 'not stated' if missing. No company background.\n"
        f"{json.dumps(items)}"
    )

    wording_by_id: dict[str, _JobCardWording] = {}
    for _ in range(2):
        try:
            structured_llm = get_llm().with_structured_output(_JobCardList)
            res = structured_llm.invoke(
                [
                    SystemMessage(content="Use only the text provided; write 'not stated' if missing."),
                    HumanMessage(content=prompt),
                ]
            )
            if isinstance(res, _JobCardList):
                wording_by_id = {c.id: c for c in res.cards}
                break
        except Exception:
            continue

    cards: list[JobCard] = []
    for i, p in enumerate(recent):
        pid = str(p.get("id", i))
        w = wording_by_id.get(pid)
        cards.append(
            JobCard(
                title=p.get("title") or "not stated",
                company=p.get("company") or "not stated",
                location=p.get("location") or "not stated",
                posted_days_ago=_days_ago(p.get("created", "")),
                salary=_disclosed_salary_text(p),
                tech_required=w.tech_required if (w and w.tech_required) else ["not stated"],
                why_apply=w.why_apply if (w and w.why_apply) else "not stated",
                url=p.get("redirect_url") or "",
            )
        )
    return cards


def build_brief(
    role: str,
    location: str,
    analysis: dict[str, Any],
    run_notes: dict[str, Any],
    postings: list[dict[str, Any]] | None = None,
) -> Brief:
    """Build a Pydantic Brief using Python metrics + structured-output LLM wording (retry once)."""
    tags = compute_confidence_tags(analysis)
    outlook_label = compute_hiring_outlook(analysis)
    comp = analysis.get("compensation") or {}
    top_skills_list = [s["skill"] for s in (analysis.get("top_skills") or [])]

    payload = {
        "role": role,
        "location": location,
        "analysis": analysis,
        "outlook_label": outlook_label,
        "confidence_tags": tags,
    }
    prompt = (
        "Write concise wording for this Talent Market Brief using ONLY the JSON data provided. "
        "Write 'not stated' if a detail is missing. Do not invent facts or company background.\n"
        "- summary: 2-3 sentences\n"
        "- demand_insight, salary_insight, skills_insight: 1 concise sentence each\n"
        "- outlook_reason: 1 concise sentence explaining the outlook_label from the metrics\n"
        f"{json.dumps(payload)}"
    )

    draft: _BriefDraft | None = None
    for attempt in range(2):
        try:
            structured_llm = get_llm().with_structured_output(_BriefDraft)
            res = structured_llm.invoke(
                [
                    SystemMessage(content="Use only the text provided; write 'not stated' if missing."),
                    HumanMessage(content=prompt),
                ]
            )
            if isinstance(res, _BriefDraft):
                draft = res
                break
        except Exception as exc:
            if attempt == 1:
                run_notes = dict(run_notes)
                failures = list(run_notes.get("api_failures") or [])
                failures.append(f"Brief structured output fallback: {exc}")
                run_notes["api_failures"] = failures

    if draft is None:
        draft = _fallback_draft(role, location, analysis, outlook_label)

    n_postings = int(analysis.get("relevant_count", 0))
    n_salary = int(comp.get("disclosed_count", 0))

    return Brief(
        summary=draft.summary,
        insights=[
            Insight(text=draft.demand_insight, confidence=tags["demand"], n_postings=n_postings),
            Insight(text=draft.salary_insight, confidence=tags["salary"], n_postings=n_salary),
            Insight(text=draft.skills_insight, confidence=tags["skills"], n_postings=n_postings),
        ],
        recommendations=Recommendations(
            job_title=role,
            salary_band=_format_salary_band(comp),
            top_skills=top_skills_list[:10],
        ),
        outlook=Outlook(label=outlook_label, reason=draft.outlook_reason),
        run_notes=RunNotes(**run_notes),
        sample_postings=build_job_cards(postings or []),
    )


def render_brief_markdown(brief: Brief) -> str:
    """Render a Brief Pydantic model to clean Markdown."""
    lines = [
        f"# Talent Market Brief: {brief.recommendations.job_title}",
        "",
        "## Summary",
        brief.summary,
        "",
        "## Key Insights",
    ]
    for ins in brief.insights:
        lines.append(f"- **[{ins.confidence} | n={ins.n_postings}]** {ins.text}")

    lines.extend(
        [
            "",
            "## Recommendations",
            f"- **Job Title:** {brief.recommendations.job_title}",
            f"- **Salary Band:** {brief.recommendations.salary_band}",
            f"- **Top Skills:** {', '.join(brief.recommendations.top_skills) if brief.recommendations.top_skills else 'not stated'}",
            "",
            "## Hiring Outlook",
            f"- **Label:** {brief.outlook.label}",
            f"- **Reason:** {brief.outlook.reason}",
            "",
            "## Run Notes",
            f"- **Postings Analysed:** {brief.run_notes.postings_analysed}",
            f"- **Questions Asked:** {brief.run_notes.questions_asked or ['none']}",
            f"- **Answers:** {brief.run_notes.answers or ['none']}",
            f"- **Assumptions:** {brief.run_notes.assumptions or ['none']}",
            f"- **API Failures:** {brief.run_notes.api_failures or ['none']}",
            "",
            "## Sample postings",
        ]
    )
    if not brief.sample_postings:
        lines.append("- None available.")
    else:
        for idx, card in enumerate(brief.sample_postings, start=1):
            days = f"{card.posted_days_ago}d ago" if card.posted_days_ago is not None else "date not stated"
            sal = f" | Salary: {card.salary}" if card.salary else ""
            tech = ", ".join(card.tech_required) if card.tech_required else "not stated"
            lines.append(
                f"{idx}. **{card.title}** — {card.company} ({card.location}, {days}{sal})\n"
                f"   - Tech: {tech}\n"
                f"   - Why apply: {card.why_apply}\n"
                f"   - URL: {card.url}"
            )
    return "\n".join(lines) + "\n"


def save_brief_files(brief: Brief, output_dir: str | Path = ".") -> tuple[Path, Path]:
    """Write brief.json and brief.md into output_dir."""
    out = Path(output_dir)
    out.mkdir(parents=True, exist_ok=True)
    json_path = out / "brief.json"
    md_path = out / "brief.md"
    json_path.write_text(brief.model_dump_json(indent=2), encoding="utf-8")
    md_path.write_text(render_brief_markdown(brief), encoding="utf-8")
    return json_path, md_path
