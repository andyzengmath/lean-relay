"""Run pinned Lake checks, inspect axiom reports and compare Lean source trees."""

from __future__ import annotations

import hashlib
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile

MODULE = re.compile(r"[\w][\w']*(?:\.[\w][\w']*)*")
SUMMARY = re.compile(
    r"^Inspected (\d+) declarations from (\d+) modules\. Axioms used \[([^\[\]]*)\][ \t]*$", re.M
)
REPORT = re.compile(
    r"^'.+' (?:does not depend on any axioms|depends on axioms:\s*\[([^\[\]]*)\])[ \t]*$", re.M
)
ALLOWED_AXIOMS = {"propext", "Classical.choice", "Quot.sound"}


def inventory(package):
    files = {}
    for directory, subdirs, entries in os.walk(package):
        subdirs[:] = [name for name in subdirs if not name.startswith(".")]
        for name in entries:
            if name.endswith(".lean"):
                path = Path(directory) / name
                files[path.relative_to(package).as_posix()] = hashlib.sha256(path.read_bytes()).hexdigest()
    if not files:
        raise ValueError(f"No Lean files in {package}")
    return files


def compare(package, other):
    before, after = inventory(package), inventory(other)
    only_here = sorted(before.keys() - after.keys())
    only_there = sorted(after.keys() - before.keys())
    changed = sorted(name for name in before.keys() & after.keys() if before[name] != after[name])
    return {
        "files": len(before), "other_files": len(after),
        "only_here": len(only_here), "only_there": len(only_there), "changed": len(changed),
        "sample": (changed + only_here + only_there)[:5],
    }


def digest(logs):
    # Compare actual reports. Normalize only text transport differences.
    hashes = set()
    for path in logs:
        raw = path.read_bytes()
        encoding = "utf-16" if raw.startswith((b"\xff\xfe", b"\xfe\xff")) else "utf-8-sig"
        text = raw.decode(encoding).replace("\r\n", "\n")
        hashes.add(hashlib.sha256(text.encode("utf-8")).hexdigest())
    if len(hashes) != 1:
        raise ValueError("Audit reports differ. Compare the saved logs.")
    summaries = SUMMARY.findall(text)
    reports = REPORT.findall(text)
    if len(summaries) > 1 or not reports or re.search(r"\berror[( :]|sorryAx|declaration uses .sorry.", text):
        raise ValueError("Missing, failed or incomplete axiom report.")
    starts = re.findall(r"^'.+' (?:depends|does not depend)\b", text, re.M)
    summary_starts = re.findall(r"^Inspected \d+ declarations\b", text, re.M)
    if len(reports) != len(starts) or len(summaries) != len(summary_starts):
        raise ValueError("Truncated axiom report.")
    coverage = {}
    dependencies = list(reports)
    if summaries:
        count, module_count, names = summaries[0]
        if not int(count) or not int(module_count):
            raise ValueError("Empty axiom report.")
        coverage = {"declarations": int(count), "modules": int(module_count)}
        dependencies.append(names)
    # Lean identifiers may contain primes. Compare entire names, including punctuation.
    axioms = {name.strip() for deps in dependencies if deps.strip() for name in deps.split(",")}
    if axioms - ALLOWED_AXIOMS:
        raise ValueError(f"Unexpected axioms: {sorted(axioms - ALLOWED_AXIOMS)}")
    return {
        **coverage, "reports": len(reports),
        "axioms": sorted(axioms), "sha256": hashes.pop(),
    }


def lake_env(package, bin_dir):
    env = os.environ.copy()
    search_path = env.get("PATH", "")
    if bin_dir:
        search_path = str(bin_dir.resolve(strict=True))
        env["PATH"] = search_path + os.pathsep + env.get("PATH", "")
    lake = shutil.which("lake", path=search_path)
    lean = shutil.which("lean", path=search_path)
    if not lake or not lean:
        raise ValueError("Use elan or pass --lean-bin with the pinned Lean and Lake binaries.")
    toolchain = (package / "lean-toolchain").read_text(encoding="utf-8").strip()
    pin = toolchain.split(":")[-1].removeprefix("v")
    version = subprocess.run([lean, "--version"], cwd=package, env=env, capture_output=True, text=True)
    pinned = re.fullmatch(r"\d+\.\d+\.\d+(?:-rc\d+)?", pin)
    if version.returncode or (pinned and f"version {pin}," not in version.stdout):
        raise ValueError(f"Expected Lean {pin}. Check the selected toolchain.")
    env["LEAN_NUM_THREADS"] = "1"
    return lake, env


def run_step(package, lake, env, command, log):
    with log.open("xb") as output:
        result = subprocess.run(
            [lake, *command], cwd=package, env=env, stdout=output, stderr=subprocess.STDOUT
        )
    if result.returncode:
        lines = log.read_text(encoding="utf-8", errors="replace").splitlines()
        first = next(
            (i for i, s in enumerate(lines) if re.search(r"error[: (]|exception|failed", s, re.I)), None
        )
        details = lines[-5:] if first is None else lines[first:first + 6]
        raise RuntimeError(f"Lake exited {result.returncode}. See {log}\n" + "\n".join(details)[:900])


def check(args, package, working):
    if args.module and not MODULE.fullmatch(args.module):
        raise ValueError("Pass a dotted Lean module name.")
    if args.replay and not args.module:
        raise ValueError("Specify the module to replay.")
    if args.audit and not (package / "Audit.lean").is_file():
        raise ValueError("Use --audit with a package containing Audit.lean and #print axioms checks.")
    lake, env = lake_env(package, args.lean_bin)
    working.mkdir(parents=True, exist_ok=True)
    logs = Path(tempfile.mkdtemp(prefix="lean-check-", dir=working))
    result = {"module": args.module, "logs": str(logs)}
    targets = [args.module] if args.module else []
    run_step(package, lake, env, ["--wfail", "build", *targets], logs / "build.log")
    result["build"] = "passed"
    # Separate Lean invocations need their own warning policy.
    lean = ["env", "lean", "-DwarningAsError=true", "-j1"]
    if args.audit:
        log = logs / "audit.log"
        run_step(package, lake, env, [*lean, "Audit.lean"], log)
        report = digest([log])
        source = (package / "Audit.lean").read_text(encoding="utf-8")
        expected = len(re.findall(r"^\s*#print\s+axioms\s+", source, re.M))
        if report["reports"] != expected:
            raise ValueError(f"Named axiom reports differ from the expected {expected}. See {log}")
        result["audit"] = report
    for index, example in enumerate(args.example):
        path = example.resolve(strict=True)
        run_step(package, lake, env, [*lean, str(path)], logs / f"example-{index}.log")
        result.setdefault("examples", []).append(path.name)
    if args.replay:
        run_step(package, lake, env, ["env", "leanchecker", "--verbose", args.module], logs / "replay.log")
        result["replay"] = "passed"
    return result


def add_commands(commands):
    build = commands.add_parser("check", help="Build the target and run requested checks serially")
    build.add_argument("module", nargs="?", help="Lean module, or use the package default targets")
    build.add_argument("--lean-bin", type=Path)
    build.add_argument("--audit", action="store_true")
    build.add_argument("--example", type=Path, action="append", default=[])
    build.add_argument("--replay", action="store_true")
    comparison = commands.add_parser("compare", help="Compare Lean files with a second checkout")
    comparison.add_argument("other", type=Path)
    for sub in (build, comparison):
        sub.add_argument("--package", type=Path)
    summary = commands.add_parser("digest", help="Summarize successful audit logs")
    summary.add_argument("logs", type=Path, nargs="+")


def execute(args, project_dir, working):
    if args.command == "digest":
        return digest(args.logs)
    package = (args.package or project_dir).resolve(strict=True)
    if args.command == "compare":
        return compare(package, args.other.resolve(strict=True))
    working.mkdir(parents=True, exist_ok=True)
    lock = working / "build.lock"
    try:
        lock.mkdir()
    except FileExistsError:
        raise ValueError(f"Check the running build or interrupted lock at {lock}") from None
    try:
        return check(args, package, working)
    finally:
        lock.rmdir()
