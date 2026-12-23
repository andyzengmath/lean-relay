<a href="https://andyzengmath.github.io/lean-relay/">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/banner.png">
    <img src="docs/media/banner.gif" width="100%" alt="Lean Relay. Explore 14 Lean 4 specialist skills with M365 Copilot or a native agent. Open the interactive demo.">
  </picture>
</a>

<p align="center">
  <a href="https://andyzengmath.github.io/lean-relay/"><strong>Interactive demo</strong></a> &nbsp;·&nbsp;
  <a href="#quickstart">Quickstart</a> &nbsp;·&nbsp;
  <a href="#connect-a-specialist">Setup</a> &nbsp;·&nbsp;
  <a href="#skill-directory">Skill directory</a>
</p>

**Lean Relay** is a CLI and agent skill for Lean 4 formalization. Give a specialist one goal and the files it needs. Get a compact progress report, inspect the full answer when it arrives, and run the proof through Lean locally.

Try switching from M365 to a native worker, or change a source file mid-review to see why the result becomes stale. The browser demo runs entirely on your device. [Open the walkthrough →](https://andyzengmath.github.io/lean-relay/)

## Quickstart

Check a real proof with Python 3.10+ and [elan](https://github.com/leanprover/elan). This example uses Lean’s core library and runs without a model account. On first use, elan may download the pinned toolchain.

```sh
git clone https://github.com/andyzengmath/lean-relay.git
cd lean-relay
python scripts/relay.py check RelayDemo --package example --audit --replay
```

The example proves that adding zero on the left preserves a natural number.

```lean
theorem zero_left (n : Nat) : 0 + n = n := by
  exact Nat.zero_add n
```

Look for `"build":"passed"`, `"axioms":[]` and `"replay":"passed"`. These are the results of building the module, running `#print axioms` on the declaration and replaying the module with `leanchecker`. [Source](example/RelayDemo.lean) · [Audit](example/Audit.lean)

## How it works

<a href="https://andyzengmath.github.io/lean-relay/?scenario=native">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/workflow.png">
    <img src="docs/media/workflow.gif" width="100%" alt="A Lean goal and a specialist skill travel through M365 or a native agent. The coordinator checks the delivery before Lean checks the proof.">
  </picture>
</a>

1. **Choose a skill.** `plan prove` locates `lean-proof-patterns`. The coordinator includes its instructions and the UTF-8 sources you name.
2. **Send the task once.** Choose a route below. Each action has a unique ID so the host can resume the original job.
3. **Check the reply.** Match the input hashes, context report and review scopes. Read the full evidence before applying a change.
4. **Verify locally.** Build the edited module, review its assumptions and replay its proof terms.

| Route | Behavior | Try it |
| --- | --- | --- |
| `auto` · default | Tries M365 first. Missing CLI, account access or capability triggers a native handoff before submission. | [Simulate fallback](https://andyzengmath.github.io/lean-relay/?scenario=fallback) |
| `m365` | Requires an authorized M365 route through Deep Think’s `ensemble-ultra` profile. | [Trace M365](https://andyzengmath.github.io/lean-relay/?scenario=m365) |
| `native` | Skips M365 discovery and gives the current host a packet for a fresh agent. | [Trace native](https://andyzengmath.github.io/lean-relay/?scenario=native) |

A busy dispatcher pauses the next M365 call. Changed inputs and incomplete reviews return a nonzero exit status. [Simulate a stale source](https://andyzengmath.github.io/lean-relay/?scenario=changed)

<details>
<summary><strong>Resume an interrupted assignment</strong></summary>

From the original working directory, run `python scripts/relay.py status ACTION`.

- `handoff_unconfirmed` returns the original native packet and message while its inputs are current. Check host history for an existing worker before dispatching.
- `prepared` means the M365 request is frozen and awaiting submission. Use `python scripts/relay.py launch ACTION` to authorize that exact request. Relay checks its source hashes again.
- `launched` means you can use `python scripts/relay.py collect ACTION --wait`.
- For an unknown launch or result, reconcile the original request through Deep Think. Relay blocks relaunch once a submission has been recorded.

</details>

## Connect a specialist

Both delegation routes use the public [Deep Think](https://github.com/andyzengmath/deep-think) scripts to handle packets and receipts. For a project-local trial, run these commands from this checkout. They install Deep Think locally and point Relay at the toolkit’s skills.

```sh
git clone https://github.com/andyzengmath/deep-think.git .agents/skills/deep-think
git clone https://github.com/scottnarmstrong/LeanAutoformalizationSkills.git .agents/lean-toolkit
python scripts/relay.py plan prove --skills-dir .agents/lean-toolkit/skills
```

For repeated use, put this repository in your host’s skills directory as `lean-relay`. Install individual skills using the [toolkit instructions](https://github.com/scottnarmstrong/LeanAutoformalizationSkills). Relay also finds skills installed under `.agents/skills`, `.claude/skills` and `.github/skills` in your working directory, or in your user-level Codex, Agent Skills, Claude and Copilot directories.

### Native agent

In an agent host, point the coordinator at [SKILL.md](SKILL.md) and ask it to run this assignment through the native route.

```sh
python scripts/relay.py run prove --backend native --action zero-left-01 --skills-dir .agents/lean-toolkit/skills --source example/RelayDemo.lean --prompt "Explain why the proof works and identify the exact library lemma."
```

A standalone shell returns `native_dispatch_required`. The host passes the returned `message` to its native agent API, attaches the real worker ID and saves the full Markdown response, including the delivery report. Use the same working directory to collect it.

```sh
python scripts/relay.py attach zero-left-01 --agent-id WORKER_ID
python scripts/relay.py collect zero-left-01 --agent-id WORKER_ID --answer-file .lean-relay/answer.md
python scripts/relay.py status zero-left-01
```

### M365 Copilot

Install and authenticate [m365-copilot-api](https://github.com/andyzengmath/m365-copilot-api) for this route. Use `auto` or `m365` when authorized to send the selected files and spend M365 credits. Collect the same action after submission.

```sh
python scripts/relay.py run prove --backend m365 --action zero-left-02 --skills-dir .agents/lean-toolkit/skills --source example/RelayDemo.lean --prompt "Identify the lemma and explain the proof term."
python scripts/relay.py collect zero-left-02 --wait
```

### Independent review

Pass a frozen `--candidate FILE`, one `--scope ID` per obligation, and a prompt defining each scope. Use a fresh worker. Every requested scope must be present and graded `no_defects` for a passing review. Lean and the original mathematical statement determine whether to accept the proof.

```sh
python scripts/relay.py run statement --backend native --action zero-audit-01 --skills-dir .agents/lean-toolkit/skills --candidate example/RelayDemo.lean --scope LEFT --prompt "LEFT means zero is the left operand for every natural number. Check the exact binders and conclusion."
```

## Skill directory

Run `python scripts/relay.py plan` to inspect this host. Each phase resolves one installed skill. [Explore the skill picker](https://andyzengmath.github.io/lean-relay/#skills)

| Phase | Skill | Use it to |
| --- | --- | --- |
| `start` | `lean-workflow` | Choose an initial build target |
| `statement` | `lean-statement-audit` | Check hypotheses against a paper |
| `design` | `lean-project-architecture` | Plan the public API and imports |
| `dependencies` | `build-proof-dependency-graph` | Trace prerequisites |
| `coordinate` | `lean-orchestrator` | Divide a large proof into assignments |
| `formalize` | `aris:lean-formalize` | Assemble a result from its lemmas |
| `search` | `lean-search-discovery` | Find existing Mathlib declarations |
| `prove` | `lean-proof-patterns` | Close a specific goal |
| `debug` | `lean4` | Inspect a failing tactic |
| `analysis` | `lean-learnings` | Check analytical assumptions and coercions |
| `style` | `lean-naming-style` | Review names and namespaces |
| `profile` | `lean-elaboration` | Locate slow elaboration |
| `benchmark` | `lean-elaboration-test` | Plan a build measurement |
| `release` | `lean-public-release` | Review the files selected for publication |

Twelve mappings use [LeanAutoformalizationSkills](https://github.com/scottnarmstrong/LeanAutoformalizationSkills). The `debug` and `formalize` phases use the separately installed [Lean 4 Skills](https://github.com/cameronfreer/lean4-skills) and [ARIS](https://github.com/wanshuiyin/Auto-claude-code-research-in-sleep) toolkits.

<details>
<summary><strong>Local checks, records and development</strong></summary>

Run `python /path/to/lean-relay/scripts/relay.py` from a Lake project with one of these commands.

| Command | Result |
| --- | --- |
| `check MyLib.Module` | Build a focused module with warnings treated as failures |
| `check MyLib.Module --replay` | Replay the module with `leanchecker` |
| `check --audit` | Run the package’s `Audit.lean` and check the named axiom reports |
| `compare OTHER_DIR` | Compare Lean sources outside hidden directories |
| `digest FIRST.log SECOND.log` | Compare axiom reports after encoding and newline normalization |
| `status ACTION` | Inspect an assignment and check for source drift |

Local packets, responses and build logs live in `.lean-relay/`. Keep them private. Builds, audit files and `--example FILE` checks treat Lean warnings as errors. The audit permits `propext`, `Classical.choice` and `Quot.sound`. Add `--lean-bin PATH` to select a toolchain explicitly.

Run `python -m unittest discover -s scripts` to exercise the offline checks. The delivery tests use Deep Think and simulated M365 responses. Open `docs/index.html` to preview the walkthrough locally.

</details>

## Contribute

A small failing Lean example makes a useful issue. Include the toolchain version, the command and the first diagnostic. [Open an issue](https://github.com/andyzengmath/lean-relay/issues/new)
