"""Regression tests use temporary records and no live model calls."""

import json
from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

import lean_checks
import relay as workflow

WORKSPACE = Path(__file__).resolve().parent


@unittest.skipUnless(workflow.RUNNER, "Install Deep Think to test specialist receipts")
class SpecialistRouting(unittest.TestCase):
    def setUp(self):
        scratch = tempfile.TemporaryDirectory(dir=WORKSPACE)
        self.addCleanup(scratch.cleanup)
        self.root = Path(scratch.name)
        root = patch.object(workflow, "ROOT", self.root / "transcripts")
        root.start()
        self.addCleanup(root.stop)
        api = patch.object(workflow, "m365_command")
        self.api = api.start()
        self.addCleanup(api.stop)
        self.catalog = {
            "source": "local fixture", "observed_at": "2026-12-22T12:00:00Z",
            "runtime": {"live": True, "models": [{"id": "gpt-6.3-astra", "efforts": ["max"]}]},
            "chat": {"models": []},
        }
        skill = self.root / "lean-naming-style"
        skill.mkdir()
        (skill / "SKILL.md").write_text("Check names.", encoding="utf-8")
        self.source = self.root / "Triangle.lean"
        self.source.write_text("-- β and a code fence " + "```", encoding="utf-8")
        self.cli = workflow.parser()

    def assignment(self, *extra):
        return self.cli.parse_args([
            "run", "style", "--action", "triangle", "--skills-dir", str(self.root),
            "--prompt", "Review names.", "--candidate", str(self.source), "--scope", "NAMES", *extra,
        ])

    def test_unavailable_preflight_native_binding_and_scope_checks(self):
        self.api.side_effect = FileNotFoundError("missing CLI")
        handoff = workflow.run(self.assignment())
        self.assertEqual(handoff["status"], "native_dispatch_required")
        self.assertEqual(self.api.call_count, 1)
        packet = Path(handoff["packet"]).read_text(encoding="utf-8")
        self.assertIn("Check names.", packet)
        self.assertIn("β and a code fence", packet)
        schema = json.loads(packet.split("## Delivery report\n```json\n")[-1].split("\n```")[0])
        schema.update(packet_sha256=handoff["packet_sha256"], read_complete=True, context_loss=False)
        scope = schema["review"]["scopes"][0]
        scope.update(grade="no_defects", summary="Examined the declaration.")
        workflow.resume(self.cli.parse_args(["attach", "triangle", "--agent-id", "one"]))
        answer = self.root / "response.md"
        args = self.cli.parse_args(
            ["collect", "triangle", "--agent-id", "one", "--answer-file", str(answer)]
        )
        fence = "```"

        def save():
            text = f"Checked names.\n## Delivery report\n{fence}json\n{json.dumps(schema)}\n{fence}"
            answer.write_text(text, encoding="utf-8")

        schema["context_loss"] = None
        save()
        with self.assertRaisesRegex(RuntimeError, "context"):
            workflow.resume(args)
        schema["context_loss"] = False
        scope["id"] = "OTHER"
        save()
        with self.assertRaisesRegex(RuntimeError, "scope"):
            workflow.resume(args)
        scope["id"] = "NAMES"
        save()
        args.agent_id = "two"
        with self.assertRaisesRegex(ValueError, "bound agent"):
            workflow.resume(args)
        args.agent_id = "one"
        self.assertEqual(workflow.resume(args)["grades"], {"NAMES": "no_defects"})
        self.source.write_text("-- revised", encoding="utf-8")
        status = workflow.resume(self.cli.parse_args(["status", "triangle"]))
        self.assertTrue(status["stale_sources"])
        self.assertEqual(self.api.call_count, 1)

    def test_native_skips_m365_and_same_action_cannot_launch_again(self):
        workflow.run(self.assignment("--backend", "native"))
        with self.assertRaisesRegex(ValueError, "Existing action"):
            workflow.run(self.assignment())
        self.api.assert_not_called()

    def test_retry_preserves_first_agent_binding(self):
        writer = workflow.records._write_once
        workflow.run(self.assignment("--backend", "native"))
        args = self.cli.parse_args(["attach", "triangle", "--agent-id", "first"])
        for _ in range(2):
            self.assertEqual(workflow.resume(args)["agent_id"], "first")
        args.agent_id = "replacement"
        with self.assertRaises(workflow.records.NativeResearchError):
            workflow.resume(args)
        status = workflow.resume(self.cli.parse_args(["status", "triangle"]))
        self.assertEqual(status["agent_id"], "first")
        self.assertIs(workflow.records._write_once, writer)

    def test_native_review_requires_fresh_agent(self):
        first = self.assignment("--backend", "native")
        first.action = "construction"
        first.candidate = None
        first.scope = []
        workflow.run(first)
        workflow.resume(self.cli.parse_args(["attach", first.action, "--agent-id", "author"]))
        workflow.run(self.assignment("--backend", "native"))
        with self.assertRaisesRegex(ValueError, "fresh"):
            workflow.resume(self.cli.parse_args(["attach", "triangle", "--agent-id", "author"]))

    def test_missing_role_capability_and_forced_m365(self):
        self.catalog["runtime"]["models"] = []
        self.api.return_value = self.catalog
        with self.assertRaisesRegex(RuntimeError, "Astra"):
            workflow.run(self.assignment("--backend", "m365"))
        self.assertEqual(workflow.run(self.assignment())["backend"], "native")

    def test_unknown_launch_never_falls_back(self):
        self.api.side_effect = [self.catalog, RuntimeError("lost launch response")]
        with self.assertRaisesRegex(RuntimeError, "lost launch"):
            workflow.run(self.assignment())
        record = workflow.records._read_record(workflow.job_folder("triangle") / "route.json")
        self.assertEqual(record["backend"], "m365")
        self.assertIn("--authorize-m365", self.api.call_args.args)
        with self.assertRaisesRegex(ValueError, "Existing action"):
            workflow.run(self.assignment("--backend", "native"))
        self.assertEqual(self.api.call_count, 2)

    def test_busy_dispatcher_does_not_trigger_a_second_worker(self):
        with workflow.records._lock(workflow.ROOT / ".m365-dispatch"):
            with self.assertRaisesRegex(RuntimeError, "lock"):
                workflow.run(self.assignment())
        self.api.assert_not_called()

    def test_rejected_delivery_and_stale_review_fail_the_cli(self):
        for status in (
            {"status": "incomplete_delivery", "failure": "missing attestation"},
            {"status": "delivered", "review": "defects"},
            {"status": "delivered", "review": "inconclusive"},
            {"status": "delivered", "review": "no_defects", "grades": {"A": "inconclusive"}},
            {"status": "assessed", "stale_sources": True},
        ):
            with self.subTest(status=status), patch.object(workflow, "resume", return_value=status):
                with patch.object(sys, "argv", ["relay.py", "status", "task"]):
                    with redirect_stdout(StringIO()):
                        self.assertEqual(workflow.main(), 1)

    def test_complete_review_is_required_even_when_reloading_a_receipt(self):
        request = {"action_id": "r", "request_id": "1", "role": "audit", "scopes": ["A", "B"],
                   "sources": []}
        receipt = {"model_review": {"verdict": "no_defects", "scopes": [
            {"id": "A", "grade": "no_defects"}]}}
        with self.assertRaisesRegex(ValueError, "scopes"):
            workflow.summary("native", "delivered", self.root, request, receipt)


class LocalUse(unittest.TestCase):
    def test_plan_without_external_skills(self):
        with tempfile.TemporaryDirectory(dir=WORKSPACE) as temp:
            args = workflow.parser().parse_args(["plan", "prove", "--skills-dir", temp])
            result = workflow.plan(args)
        self.assertEqual(result["prove"]["skill"], "lean-proof-patterns")
        self.assertFalse(result["prove"]["available"])

    def test_axiom_free_check_without_custom_summary(self):
        with tempfile.TemporaryDirectory(dir=WORKSPACE) as temp:
            log = Path(temp) / "lean.log"
            log.write_text("'RelayDemo.zero_left' does not depend on any axioms\n", encoding="utf-8")
            result = lean_checks.digest([log])
        self.assertEqual(result["reports"], 1)
        self.assertEqual(result["axioms"], [])


class AuditReports(unittest.TestCase):
    def test_line_endings_are_normalized_but_changed_reports_are_rejected(self):
        with tempfile.TemporaryDirectory(dir=WORKSPACE) as temp:
            first, second = Path(temp) / "a.log", Path(temp) / "b.log"
            text = ("Inspected 10 declarations from 2 modules. Axioms used [propext]\n"
                    "'RelayDemo.identity' depends on axioms: [propext]\n")
            first.write_bytes(text.encode("utf-8"))
            second.write_bytes(text.replace("\n", "\r\n").encode("utf-16"))
            self.assertEqual(lean_checks.digest([first, second])["reports"], 1)
            second.write_text(text.replace("10", "11"), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "differ"):
                lean_checks.digest([first, second])
            second.write_text(text.replace("propext", "extra_axiom"), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "Unexpected axioms"):
                lean_checks.digest([second])

    def test_compare_exit_codes(self):
        with tempfile.TemporaryDirectory(dir=WORKSPACE) as temp:
            source, copy = Path(temp) / "source", Path(temp) / "copy"
            for directory in (source, copy):
                directory.mkdir()
                (directory / "MyLibrary.lean").write_text("module\n")
            (source / ".lake").mkdir()
            (source / ".lake" / "Ignored.lean").write_text("module\n")
            argv = ["relay.py", "compare", str(copy), "--package", str(source)]
            with patch.object(sys, "argv", argv), redirect_stdout(StringIO()):
                self.assertEqual(workflow.main(), 0)
                (copy / "MyLibrary.lean").write_text("module\n-- changed\n")
                self.assertEqual(workflow.main(), 1)


if __name__ == "__main__":
    unittest.main()
