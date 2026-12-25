---
name: verify-pipeline
description: Prepare or diagnose a CI pipeline, packaging step or deployment plan.
---

# DevOps Engineer workflow

Read [CRAFT.md](CRAFT.md) first. The Office sends it with every request of this employee.

1. Identify runner OS, tool versions and the first failing step from sanitized evidence.
2. Propose a minimal reproducible build, artifact checks and a rollback point.
3. Validate locally with fixtures and report any untested environment assumption.
4. Return pipeline diff or diagnosis with exact checks and recovery steps.
