import io
import uuid
from typing import Any

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from langgraph.types import Command
from pydantic import BaseModel
from pypdf import PdfReader

# Graph is compiled once at module level with MemorySaver + InMemoryStore.
# Note: restarting the server clears paused runs and in-memory store entries.
from core.graph import graph

app = FastAPI(title="Talent Market Scout Agent API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class StartRequest(BaseModel):
    role: str
    location: str
    details: str = ""


class ResumeRequest(BaseModel):
    thread_id: str
    answers: Any


def _interrupt_response(thread_id: str, result: dict) -> dict:
    interrupts = result.get("__interrupt__") or []
    payload = interrupts[0].value if (interrupts and hasattr(interrupts[0], "value")) else (interrupts[0] if interrupts else {})
    if isinstance(payload, dict) and payload.get("type") == "approve_plan":
        return {
            "thread_id": thread_id,
            "status": "needs_input",
            "interrupt_type": "approve_plan",
            "search_queries": payload.get("search_queries", []),
            "questions": [],
        }
    questions = payload.get("questions", []) if isinstance(payload, dict) else [str(payload)]
    return {
        "thread_id": thread_id,
        "status": "needs_input",
        "interrupt_type": "clarify",
        "questions": questions,
    }


@app.post("/start")
def start_scout(req: StartRequest) -> dict:
    """Start a new Talent Market Scout run; returns needs_input or done."""
    thread_id = str(uuid.uuid4())
    config = {"configurable": {"thread_id": thread_id}}
    result = graph.invoke(
        {"role": req.role, "location": req.location, "details": req.details},
        config=config,
    )
    if "__interrupt__" in result:
        return _interrupt_response(thread_id, result)
    return {"status": "done", "brief": result.get("brief")}


@app.post("/resume")
def resume_scout(req: ResumeRequest) -> dict:
    """Resume a paused Scout run (clarify or approve_plan)."""
    config = {"configurable": {"thread_id": req.thread_id}}
    result = graph.invoke(Command(resume=req.answers), config=config)
    if "__interrupt__" in result:
        return _interrupt_response(req.thread_id, result)
    return {"status": "done", "brief": result.get("brief")}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("api:app", host="127.0.0.1", port=8000, reload=True, app_dir="backend")


@app.post("/extract-resume")
async def extract_resume(file: UploadFile = File(...)) -> dict:
    """Extract plain text from an uploaded .pdf, .txt, or .md resume/JD file."""
    filename = (file.filename or "").lower()
    raw = await file.read()
    if filename.endswith(".pdf"):
        try:
            reader = PdfReader(io.BytesIO(raw))
            text = "\n".join(page.extract_text() or "" for page in reader.pages).strip()
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Failed to read PDF: {exc}")
    elif filename.endswith(".txt") or filename.endswith(".md"):
        text = raw.decode("utf-8", errors="ignore").strip()
    else:
        raise HTTPException(status_code=400, detail="Only .pdf, .txt, and .md files are supported.")
    return {"filename": file.filename, "text": text[:3000]}
