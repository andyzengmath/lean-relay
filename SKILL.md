---
name: lean-relay
description: Route a bounded Lean 4 formalization, debugging or proof review task to an installed specialist via M365 Copilot or the host’s native agent API, then check the result locally.
---

# Lean Relay

Run `lean-relay` from the user's project when installed on PATH. Otherwise
use `python /path/to/lean-relay/scripts/relay.py`.
Keep the same working directory throughout an assignment. The commands below
use this entry point. [Setup and examples](README.md#quickstart).

## Choose the assignment

Use `plan` to see available phases or `plan PHASE` to locate a specific skill.
For local work, read just that skill. For delegation, run `run PHASE` with
a fresh `--action` ID, a bounded `--prompt` or `--prompt-file` and the
relevant UTF-8 files as repeated `--source` arguments. The runner includes
the selected skill. Supply referenced guidance as sources when needed.

Use `--backend auto` for authorized M365 work with native fallback.
Use `--backend native` when the user wants host-only delegation.
For independent review, include `--candidate FILE` and one `--scope ID`
per obligation. Explain the obligations in the prompt and use a fresh agent.

## Follow the selected route

- For M365 use `collect ACTION --wait`. After interruption check `status ACTION`.
  For a `prepared` request, `launch ACTION` submits the original packet with
  the user's M365 authorization. Reconcile uncertain outcomes through Deep Think.
- On `native_dispatch_required`, pass the returned `message` to one fresh
  worker through the current host's agent API. In Codex use `spawn_agent`
  with `fork_context=false`. Use the host's default model. Immediately
  record the real worker ID with `attach ACTION --agent-id ID`.
  Wait on that worker, save its entire reply as UTF-8 Markdown in
  `.lean-relay/`, and run `collect ACTION --agent-id ID --answer-file FILE`.
  Recover an interrupted handoff from host history. If delegation is
  unavailable, report the pending packet.
- As a worker, read the packet in full and return the requested evidence
  and delivery report. Leave dispatch, edits and verification to the host.

## Check the result

Read the full evidence before accepting a change. Check the hypotheses
against the original claim. Resolve stale sources or failed review scopes.
Run `check MODULE` for the affected target and `check MODULE --replay` for
kernel replay. Run the project's own acceptance checks. Report what Lean
checked, any unresolved obligation and the relevant source locations.
Keep transcripts and credentials private.
