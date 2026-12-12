# Talent Market Scout Agent

A LangGraph + LangChain agent that scouts live job postings via the Adzuna `search` API, clarifies ambiguous hiring requests, computes market stats in plain Python, extracts skills from snippets, and produces a structured hiring brief (`brief.json` and `brief.md`).

## What It Does
1. **Intake & Clarification (`intake` -> `clarify`)**: Checks whether the role, location, and country (`in`/`us`) are specific enough. If vague (e.g., `"Engineer"` in `"Texas"`), pauses with LangGraph `interrupt()` to ask 1–3 targeted questions (re-asks once on vague replies, then proceeds with a stated assumption).
2. **Search Planning & Fetching (`plan` -> `fetch` -> `broaden`)**: Plans title variants and calls the Adzuna `search` endpoint via a LangChain `@tool` (15s timeout, 2x backoff retry, max 50/page). Deduplicates postings and filters for title relevance (`>= 50%` role words). Broadens up to 2 times if `< 20` relevant postings are found.
3. **Analysis (`analyse`)**: Computes demand volume, 7-day freshness, top 5 employers, and annualized compensation (median, Q1–Q3, % disclosing pay) in plain Python. Extracts and normalizes skills via LLM in batches of 100 when `> 200` postings, counting each skill once per posting.
4. **Briefing (`brief`)**: Assigns Python-computed confidence tags (`High`/`Medium`/`Low`) and a demand-side hiring outlook (`Favourable`/`Competitive`/`Hard to fill`), uses `llm.with_structured_output` (with retry + fallback) for narrative wording, and writes `brief.json` and `brief.md`.

## Setup
```bash
uv venv .venv
uv pip install --python .venv/bin/python langgraph langchain langchain-core langchain-nvidia-ai-endpoints langchain-openai python-dotenv pydantic requests
cp .env.example .env
```
Edit `.env` and set:
- `ADZUNA_ID` and `ADZUNA_KEY`
- `LLM_MODEL` (e.g., `nvidia:meta/llama-3.3-70b-instruct`)
- Your provider API key (e.g., `NVIDIA_API_KEY`)

## Run
```bash
.venv/bin/python backend/main.py --role "Data Analyst" --location "Bangalore"
```
Or test the clarification interrupt flow:
```bash
.venv/bin/python backend/main.py --role "Engineer" --location "Texas"
```

Or run the FastAPI server:
```bash
.venv/bin/uvicorn api:app --app-dir backend --reload
```

Or run the React frontend (connects to FastAPI on port 8000):
```bash
cd frontend && npm run dev
```

## Known Limitations
- **Snippet-only skills**: Adzuna `search` returns truncated description snippets, so extracted skills are partial (skill insights are automatically downgraded one confidence level).
- **Demand-side outlook**: The hiring outlook (`Favourable` / `Competitive` / `Hard to fill`) is a demand-side heuristic based on posting volume, employer concentration, and 7-day freshness — not a candidate-supply measure.
- **No close dates**: Adzuna postings do not include application close dates.
- **In-memory checkpointing**: `MemorySaver` stores paused `clarify` threads in-process; restarting the process clears paused runs.
