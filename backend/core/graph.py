import json
from typing import Any

from langchain_core.messages import HumanMessage, SystemMessage
from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.store.base import BaseStore
from langgraph.store.memory import InMemoryStore
from langgraph.types import interrupt

from core.analysis import analyse_postings
from core.briefing import build_brief
from core.state import ScoutState
from core.tools import (
    dedupe_postings,
    get_llm,
    infer_country,
    is_relevant,
    pop_api_failures,
    search_adzuna_jobs,
)

VAGUE_ROLES = {"", "engineer", "developer", "manager", "analyst", "consultant", "intern"}
VAGUE_LOCATIONS = {"", "texas", "california", "india", "usa", "us", "uk", "remote", "anywhere"}
VAGUE_ANSWERS = {"", "any", "anything", "idk", "dont know", "don't know", "whatever", "n/a", "none"}
SENIORITY_WORDS = {"senior", "sr", "junior", "jr", "lead", "principal", "staff", "entry"}


def _is_vague_request(role: str, location: str) -> bool:
    r = role.strip().lower()
    loc = location.strip().lower()
    return r in VAGUE_ROLES or loc in VAGUE_LOCATIONS or infer_country(location) is None


def _is_vague_answer(answer: str) -> bool:
    return answer.strip().lower() in VAGUE_ANSWERS or len(answer.strip()) < 3


def _build_clarify_questions(role: str, location: str, attempts: int) -> list[str]:
    """Generate 1-3 targeted clarification questions (LLM with deterministic fallback)."""
    fallback: list[str] = []
    if role.lower() in VAGUE_ROLES:
        fallback.append(f"What specific {role or 'job'} title or specialty are you hiring for?")
    if location.lower() in VAGUE_LOCATIONS:
        fallback.append(f"Which specific city in {location or 'your target country'} should we search?")
    if infer_country(location) is None:
        fallback.append("Which country should we search: India (in) or United States (us)?")
    if not fallback:
        fallback.append("Any seniority level or must-have skills to focus on?")

    try:
        llm = get_llm()
        prompt = (
            f"Role: '{role or 'missing'}'\nLocation: '{location or 'missing'}'\n"
            "Generate 1 to 3 short, targeted clarification questions as a JSON list of strings. "
            "Use only the text provided; write 'not stated' if missing. No extra prose."
        )
        resp = llm.invoke([SystemMessage(content="Return only a JSON array of 1-3 strings."), HumanMessage(content=prompt)])
        parsed = json.loads(str(resp.content).strip().strip("`").removeprefix("json").strip())
        if isinstance(parsed, list) and all(isinstance(q, str) for q in parsed) and 1 <= len(parsed) <= 3:
            questions = parsed
        else:
            questions = fallback
    except Exception:
        questions = fallback

    if attempts > 0:
        questions = [f"Your previous answer was too broad. {q}" for q in questions]
    return questions[:3]


def intake(state: ScoutState, store: BaseStore | None = None) -> dict:
    """Normalize initial user inputs, initialize run_notes, and check LangGraph Store."""
    notes = dict(state.get("run_notes") or {})
    notes.setdefault("questions_asked", [])
    notes.setdefault("answers", [])
    notes.setdefault("postings_analysed", 0)
    notes.setdefault("assumptions", [])
    notes.setdefault("api_failures", [])

    role = (state.get("role") or "").strip()
    location = (state.get("location") or "").strip()
    if store is not None and role and location:
        mem_key = f"{role.lower()}::{location.lower()}"
        prev = store.get(("market_memory",), mem_key)
        if prev and isinstance(prev.value, dict):
            notes["assumptions"] = list(notes["assumptions"]) + [
                f"Prior LangGraph Store memory found (last outlook: {prev.value.get('outlook', 'unknown')}, "
                f"postings: {prev.value.get('postings_analysed', 0)})."
            ]

    return {
        "role": role,
        "location": location,
        "details": (state.get("details") or "").strip(),
        "answers": list(state.get("answers") or []),
        "clarify_attempts": state.get("clarify_attempts", 0),
        "broaden_retries": state.get("broaden_retries", 0),
        "postings": list(state.get("postings") or []),
        "run_notes": notes,
    }


def route_after_intake(state: ScoutState) -> str:
    """Route to clarify if role/location is missing/vague or country unclear, else plan."""
    if _is_vague_request(state.get("role", ""), state.get("location", "")):
        return "clarify"
    return "plan"


def clarify(state: ScoutState) -> dict:
    """Ask 1-3 targeted questions via interrupt(); re-ask once if vague, then assume."""
    attempts = state.get("clarify_attempts", 0)
    role = state.get("role", "")
    location = state.get("location", "")
    questions = _build_clarify_questions(role, location, attempts)

    # Pause graph execution; node re-runs from the top on resume (no side effects above).
    user_reply = interrupt({"questions": questions})
    reply_text = str(user_reply).strip()

    answers = list(state.get("answers") or [])
    answers.append(reply_text)

    notes = dict(state.get("run_notes") or {})
    notes["questions_asked"] = list(notes.get("questions_asked") or []) + questions
    notes["answers"] = list(notes.get("answers") or []) + [reply_text]

    new_attempts = attempts + 1
    if _is_vague_answer(reply_text) and new_attempts >= 2:
        assumptions = list(notes.get("assumptions") or [])
        assumptions.append(
            f"Clarification remained vague after re-ask; proceeding with '{role or 'Software Engineer'}' in '{location or 'US'}'."
        )
        notes["assumptions"] = assumptions

    return {
        "questions": questions,
        "answers": answers,
        "clarify_attempts": new_attempts,
        "run_notes": notes,
    }


def route_after_clarify(state: ScoutState) -> str:
    """Re-ask once if the answer is vague; otherwise proceed to plan."""
    answers = state.get("answers") or []
    last_answer = answers[-1] if answers else ""
    attempts = state.get("clarify_attempts", 0)
    if _is_vague_answer(last_answer) and attempts < 2:
        return "clarify"
    return "plan"


def _effective_role_and_location(state: ScoutState) -> tuple[str, str, str]:
    role = state.get("role") or "Software Engineer"
    location = state.get("location") or "US"
    answers = [a for a in (state.get("answers") or []) if not _is_vague_answer(a)]
    if answers and role.lower() in VAGUE_ROLES:
        role = answers[0]
    country = infer_country(location) or infer_country(" ".join(answers)) or "us"
    return role, location, country


def plan(state: ScoutState) -> dict:
    """Plan Adzuna search queries with title variants, location, country, max_days_old=30."""
    role, location, country = _effective_role_and_location(state)
    variants = [role]

    try:
        llm = get_llm()
        prompt = (
            f"Role: {role}\nLocation: {location}\nDetails: {state.get('details') or 'not stated'}\n"
            "Return a JSON list of 2 close job title variants to search on Adzuna. "
            "Use only the text provided; no extra prose."
        )
        resp = llm.invoke([SystemMessage(content="Return only a JSON array of strings."), HumanMessage(content=prompt)])
        parsed = json.loads(str(resp.content).strip().strip("`").removeprefix("json").strip())
        if isinstance(parsed, list):
            for v in parsed[:2]:
                if isinstance(v, str) and v.strip() and v.strip().lower() != role.lower():
                    variants.append(v.strip())
    except Exception:
        pass

    queries = [
        {
            "what": title,
            "where": location,
            "country": country,
            "max_days_old": 30,
            "target_count": 50,
        }
        for title in variants
    ]
    return {"search_queries": queries}


def approve_plan(state: ScoutState) -> dict:
    """Second pause: let the user approve or edit the planned search queries before fetching."""
    queries = state.get("search_queries") or []
    decision = interrupt({"type": "approve_plan", "search_queries": queries})

    if isinstance(decision, dict) and isinstance(decision.get("search_queries"), list):
        return {"search_queries": decision["search_queries"]}
    if isinstance(decision, list):
        return {"search_queries": decision}
    return {"search_queries": queries}


def fetch(state: ScoutState) -> dict:
    """Let LLM with bound Adzuna @tool choose calls, execute them, dedupe, and filter."""
    queries = state.get("search_queries") or []
    role, _, _ = _effective_role_and_location(state)
    notes = dict(state.get("run_notes") or {})
    api_failures = list(notes.get("api_failures") or [])

    raw_results: list[dict[str, Any]] = []
    tool_invoked = False

    try:
        llm_with_tools = get_llm().bind_tools([search_adzuna_jobs])
        prompt = (
            "Call search_adzuna_jobs for each of these planned searches:\n"
            f"{json.dumps(queries)}"
        )
        ai_msg = llm_with_tools.invoke([HumanMessage(content=prompt)])
        for tc in getattr(ai_msg, "tool_calls", []) or []:
            if tc.get("name") == "search_adzuna_jobs":
                tool_invoked = True
                res = search_adzuna_jobs.invoke(tc.get("args") or {})
                if isinstance(res, list):
                    raw_results.extend(res)
    except Exception as exc:
        api_failures.append(f"LLM tool-calling fallback triggered: {exc}")

    if not tool_invoked:
        for q in queries:
            res = search_adzuna_jobs.invoke(q)
            if isinstance(res, list):
                raw_results.extend(res)

    api_failures.extend(pop_api_failures())
    notes["api_failures"] = api_failures

    combined = list(state.get("postings") or []) + raw_results
    deduped = dedupe_postings(combined)
    relevant = [p for p in deduped if is_relevant(p, role)]

    return {"postings": relevant, "run_notes": notes}


def route_after_fetch(state: ScoutState) -> str:
    """Broaden search if fewer than 20 relevant postings and fewer than 2 retries."""
    postings = state.get("postings") or []
    retries = state.get("broaden_retries", 0)
    if len(postings) < 20 and retries < 2:
        return "broaden"
    return "analyse"


def broaden(state: ScoutState) -> dict:
    """Drop seniority, add broader title variant, and widen location for retry."""
    retries = state.get("broaden_retries", 0) + 1
    role, location, country = _effective_role_and_location(state)
    words = [w for w in role.split() if w.lower() not in SENIORITY_WORDS]
    broad_role = " ".join(words) if words else role

    queries = [
        {
            "what": broad_role,
            "where": location if retries == 1 else "",
            "country": country,
            "max_days_old": 30,
            "target_count": 50,
        }
    ]
    return {"broaden_retries": retries, "search_queries": queries}


def analyse(state: ScoutState) -> dict:
    """Compute Python demand/salary stats and batched LLM skills from relevant postings."""
    postings = state.get("postings") or []
    retries = state.get("broaden_retries", 0)
    _, _, country = _effective_role_and_location(state)
    target_currency = "INR" if country == "in" else "USD"

    notes = dict(state.get("run_notes") or {})
    notes["postings_analysed"] = len(postings)

    if retries > 0 and len(postings) < 20:
        assumptions = list(notes.get("assumptions") or [])
        assumptions.append(f"broadened {retries} times / still thin ({len(postings)} postings)")
        notes["assumptions"] = assumptions

    analysis, skill_errors = analyse_postings(postings, target_currency=target_currency)
    if skill_errors:
        api_failures = list(notes.get("api_failures") or [])
        api_failures.extend(skill_errors)
        notes["api_failures"] = api_failures

    return {
        "analysis": analysis,
        "run_notes": notes,
    }


def brief(state: ScoutState, store: BaseStore | None = None) -> dict:
    """Assemble the Pydantic Brief and persist a compact summary to LangGraph Store."""
    role, location, _ = _effective_role_and_location(state)
    analysis = state.get("analysis") or {}
    notes = state.get("run_notes") or {}
    postings = state.get("postings") or []
    brief_model = build_brief(
        role=role,
        location=location,
        analysis=analysis,
        run_notes=notes,
        postings=postings,
    )
    if store is not None and role and location:
        mem_key = f"{role.lower()}::{location.lower()}"
        store.put(
            ("market_memory",),
            mem_key,
            {
                "role": role,
                "location": location,
                "outlook": brief_model.outlook.label,
                "salary_band": brief_model.recommendations.salary_band,
                "postings_analysed": brief_model.run_notes.postings_analysed,
            },
        )
    return {"brief": brief_model.model_dump()}


def build_graph():
    """Compile and return the Talent Market Scout StateGraph with MemorySaver + InMemoryStore."""
    builder = StateGraph(ScoutState)
    builder.add_node("intake", intake)
    builder.add_node("clarify", clarify)
    builder.add_node("plan", plan)
    builder.add_node("approve_plan", approve_plan)
    builder.add_node("fetch", fetch)
    builder.add_node("broaden", broaden)
    builder.add_node("analyse", analyse)
    builder.add_node("brief", brief)

    builder.add_edge(START, "intake")
    builder.add_conditional_edges(
        "intake",
        route_after_intake,
        {"clarify": "clarify", "plan": "plan"},
    )
    builder.add_conditional_edges(
        "clarify",
        route_after_clarify,
        {"clarify": "clarify", "plan": "plan"},
    )
    builder.add_edge("plan", "approve_plan")
    builder.add_edge("approve_plan", "fetch")
    builder.add_conditional_edges(
        "fetch",
        route_after_fetch,
        {"broaden": "broaden", "analyse": "analyse"},
    )
    builder.add_edge("broaden", "fetch")
    builder.add_edge("analyse", "brief")
    builder.add_edge("brief", END)

    return builder.compile(checkpointer=MemorySaver(), store=InMemoryStore())


graph = build_graph()
