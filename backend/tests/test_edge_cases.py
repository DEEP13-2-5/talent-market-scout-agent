import unittest
import uuid
from unittest.mock import MagicMock, patch

import requests
from langgraph.types import Command

from core.graph import build_graph


class TestEdgeCases(unittest.TestCase):
    def test_tiny_location_broadens_and_marks_thin(self):
        """Tiny location (< 20 postings) broadens twice and logs 'broadened 2 times / still thin'."""
        g = build_graph()
        tiny_results = [
            {
                "id": f"t-{i}",
                "title": "Data Analyst",
                "company": f"Co {i}",
                "location": "Smalltown",
                "created": "2026-12-10T10:00:00Z",
                "salary_min": None,
                "salary_max": None,
                "salary_is_predicted": 0,
                "description": "SQL Excel",
                "redirect_url": f"https://example.com/{i}",
                "country": "us",
            }
            for i in range(4)
        ]

        mock_tool = MagicMock()
        mock_tool.invoke.return_value = tiny_results
        def _run_to_end(g, payload, cfg):
            res = g.invoke(payload, config=cfg)
            if "__interrupt__" in res:
                res = g.invoke(Command(resume={"approved": True}), config=cfg)
            return res

        with patch("core.graph.get_llm", side_effect=RuntimeError("offline test")), patch(
            "core.briefing.get_llm", side_effect=RuntimeError("offline test")
        ), patch("core.analysis.get_llm", side_effect=RuntimeError("offline test")), patch(
            "core.graph.search_adzuna_jobs", mock_tool
        ):
            res = _run_to_end(
                g,
                {"role": "Data Analyst", "location": "Austin, TX"},
                {"configurable": {"thread_id": str(uuid.uuid4())}},
            )

        brief = res["brief"]
        self.assertEqual(brief["run_notes"]["postings_analysed"], 4)
        self.assertTrue(any("broadened 2 times / still thin" in a for a in brief["run_notes"]["assumptions"]))

    def test_no_salary_data_reports_insufficient_pay_data(self):
        """Postings with missing or predicted salaries yield 'insufficient pay data' and Low confidence."""
        g = build_graph()
        no_pay = [
            {
                "id": f"np-{i}",
                "title": "Data Analyst",
                "company": f"Firm {i}",
                "location": "Bangalore",
                "created": "2026-12-10T10:00:00Z",
                "salary_min": 500000 if i < 2 else None,
                "salary_max": 700000 if i < 2 else None,
                "salary_is_predicted": 1 if i < 2 else 0,
                "description": "SQL Python",
                "redirect_url": f"https://example.com/{i}",
                "country": "in",
            }
            for i in range(25)
        ]

        mock_tool = MagicMock()
        mock_tool.invoke.return_value = no_pay
        with patch("core.graph.get_llm", side_effect=RuntimeError("offline test")), patch(
            "core.briefing.get_llm", side_effect=RuntimeError("offline test")
        ), patch("core.analysis.get_llm", side_effect=RuntimeError("offline test")), patch(
            "core.graph.search_adzuna_jobs", mock_tool
        ):
            res = g.invoke(
                {"role": "Data Analyst", "location": "Bangalore"},
                config={"configurable": {"thread_id": str(uuid.uuid4())}},
            )
            if "__interrupt__" in res:
                res = g.invoke(Command(resume={"approved": True}), config=res["configurable"] if "configurable" in res else {"configurable": {"thread_id": list(g.checkpointer.storage.keys())[0]}})

        brief = res["brief"]
        self.assertEqual(brief["recommendations"]["salary_band"], "insufficient pay data")
        salary_insight = brief["insights"][1]
        self.assertEqual(salary_insight["confidence"], "Low")
        self.assertEqual(salary_insight["n_postings"], 0)

    def test_api_failure_retries_and_logs_run_note(self):
        """Adzuna 429/timeout retries 2x, returns [], logs api_failures, and finishes cleanly."""
        g = build_graph()
        cfg = {"configurable": {"thread_id": str(uuid.uuid4())}}
        with patch("core.graph.get_llm", side_effect=RuntimeError("offline test")), patch(
            "core.briefing.get_llm", side_effect=RuntimeError("offline test")
        ), patch.dict("os.environ", {"ADZUNA_ID": "test_id", "ADZUNA_KEY": "test_key"}), patch(
            "core.tools.time.sleep"
        ) as mock_sleep, patch(
            "core.tools.requests.get", side_effect=requests.Timeout("timed out")
        ):
            res = g.invoke({"role": "Data Analyst", "location": "Bangalore"}, config=cfg)
            if "__interrupt__" in res:
                res = g.invoke(Command(resume={"approved": True}), config=cfg)

        self.assertGreaterEqual(mock_sleep.call_count, 2)
        brief = res["brief"]
        self.assertEqual(brief["run_notes"]["postings_analysed"], 0)
        self.assertTrue(any("Adzuna API failed" in msg for msg in brief["run_notes"]["api_failures"]))

    def test_vague_answer_reasks_once_then_assumes(self):
        """Clarify re-asks once on vague answer, then proceeds with stated assumption."""
        g = build_graph()
        config = {"configurable": {"thread_id": str(uuid.uuid4())}}

        mock_tool = MagicMock()
        mock_tool.invoke.return_value = []
        with patch("core.graph.get_llm", side_effect=RuntimeError("offline test")), patch(
            "core.briefing.get_llm", side_effect=RuntimeError("offline test")
        ), patch("core.graph.search_adzuna_jobs", mock_tool):
            r1 = g.invoke({"role": "Engineer", "location": "Texas"}, config=config)
            self.assertIn("__interrupt__", r1)

            r2 = g.invoke(Command(resume="anything"), config=config)
            self.assertIn("__interrupt__", r2)

            r3 = g.invoke(Command(resume="whatever"), config=config)
            self.assertIn("__interrupt__", r3)  # Second pause: approve_plan
            r4 = g.invoke(Command(resume={"approved": True}), config=config)
            self.assertNotIn("__interrupt__", r4)

        notes = r4["brief"]["run_notes"]
        self.assertEqual(notes["answers"], ["anything", "whatever"])
        self.assertTrue(any("Clarification remained vague" in a for a in notes["assumptions"]))

    def test_store_persists_memory_across_runs(self):
        """Second run for same role+location reads prior summary from LangGraph InMemoryStore."""
        g = build_graph()
        mock_tool = MagicMock()
        mock_tool.invoke.return_value = []
        with patch("core.graph.get_llm", side_effect=RuntimeError("offline test")), patch(
            "core.briefing.get_llm", side_effect=RuntimeError("offline test")
        ), patch("core.graph.search_adzuna_jobs", mock_tool):
            c1 = {"configurable": {"thread_id": str(uuid.uuid4())}}
            g.invoke({"role": "Data Analyst", "location": "Bangalore"}, config=c1)
            g.invoke(Command(resume={"approved": True}), config=c1)

            c2 = {"configurable": {"thread_id": str(uuid.uuid4())}}
            g.invoke({"role": "Data Analyst", "location": "Bangalore"}, config=c2)
            r2 = g.invoke(Command(resume={"approved": True}), config=c2)

        self.assertTrue(
            any("Prior LangGraph Store memory found" in a for a in r2["brief"]["run_notes"]["assumptions"])
        )


if __name__ == "__main__":
    unittest.main()
