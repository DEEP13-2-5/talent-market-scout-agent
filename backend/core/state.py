from typing import TypedDict


class ScoutState(TypedDict, total=False):
    role: str  # Target job title or role requested by the user
    location: str  # Target city, region, or country for the search
    details: str  # Optional extra preferences (seniority, remote, etc.)
    questions: list[str]  # Clarification questions generated for the user
    answers: list[str]  # User answers collected across clarification rounds
    clarify_attempts: int  # Number of clarification prompts sent so far
    search_queries: list[dict]  # Planned Adzuna search parameters per variant
    broaden_retries: int  # Count of broaden loops executed (max 2)
    postings: list[dict]  # Relevant deduplicated job postings collected
    analysis: dict  # Plain-Python market stats and extracted skills
    brief: dict  # Final structured brief output
    run_notes: dict  # Audit log: questions, answers, counts, assumptions, failures
