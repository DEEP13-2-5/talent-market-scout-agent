from typing import Literal

from pydantic import BaseModel, Field


class Insight(BaseModel):
    text: str
    confidence: Literal["High", "Medium", "Low"]
    n_postings: int


class Recommendations(BaseModel):
    job_title: str
    salary_band: str
    top_skills: list[str]


class Outlook(BaseModel):
    label: Literal["Favourable", "Competitive", "Hard to fill"]
    reason: str


class RunNotes(BaseModel):
    questions_asked: list[str] = Field(default_factory=list)
    answers: list[str] = Field(default_factory=list)
    postings_analysed: int = 0
    assumptions: list[str] = Field(default_factory=list)
    api_failures: list[str] = Field(default_factory=list)


class JobCard(BaseModel):
    title: str
    company: str
    location: str
    posted_days_ago: int | None = None
    salary: str | None = None
    tech_required: list[str] = Field(default_factory=list)
    why_apply: str
    url: str


class Brief(BaseModel):
    summary: str
    insights: list[Insight]
    recommendations: Recommendations
    outlook: Outlook
    run_notes: RunNotes
    sample_postings: list[JobCard] = Field(default_factory=list)
