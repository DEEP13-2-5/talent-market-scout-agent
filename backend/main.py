import argparse
import json
import uuid

from langgraph.types import Command

from core.briefing import save_brief_files
from core.graph import graph
from core.schemas import Brief


def run_cli(role: str, location: str, details: str = "") -> dict:
    """Run the Talent Market Scout graph in the CLI, handling clarify interrupts."""
    thread_id = str(uuid.uuid4())
    config = {"configurable": {"thread_id": thread_id}}

    result = graph.invoke(
        {"role": role, "location": location, "details": details},
        config=config,
    )

    while "__interrupt__" in result:
        interrupts = result["__interrupt__"]
        payload = interrupts[0].value if hasattr(interrupts[0], "value") else interrupts[0]
        if isinstance(payload, dict) and payload.get("type") == "approve_plan":
            queries = payload.get("search_queries", [])
            print("\nPlanned search queries:")
            for idx, q in enumerate(queries, start=1):
                print(f"  {idx}. {q.get('what')} in {q.get('where')} ({q.get('country')})")
            edit = input("Press Enter to approve, or type comma-separated titles to replace: ").strip()
            if edit:
                base = queries[0] if queries else {"where": location, "country": "us", "max_days_old": 30, "target_count": 50}
                updated = [{**base, "what": t.strip()} for t in edit.split(",") if t.strip()]
                result = graph.invoke(Command(resume={"search_queries": updated}), config=config)
            else:
                result = graph.invoke(Command(resume={"approved": True}), config=config)
            continue

        questions = payload.get("questions", []) if isinstance(payload, dict) else [str(payload)]

        print("\nClarification needed:")
        for idx, q in enumerate(questions, start=1):
            print(f"  {idx}. {q}")

        answer = input("Your answer: ").strip()
        result = graph.invoke(Command(resume=answer), config=config)

    return result.get("brief", {})


def main() -> None:
    parser = argparse.ArgumentParser(description="Joveo Talent Market Scout Agent CLI")
    parser.add_argument("--role", default="", help="Target job role")
    parser.add_argument("--location", default="", help="Target location")
    parser.add_argument("--details", default="", help="Optional extra details")
    args = parser.parse_args()

    role = args.role or input("Target role: ").strip()
    location = args.location or input("Target location: ").strip()
    details = args.details

    brief = run_cli(role=role, location=location, details=details)
    if brief:
        json_path, md_path = save_brief_files(Brief(**brief), output_dir=".")
        print(f"\nSaved {json_path} and {md_path}")
    print("\n--- BRIEF OUTPUT ---")
    print(json.dumps(brief, indent=2))


if __name__ == "__main__":
    main()
