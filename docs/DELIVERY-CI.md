# CI for worker deliveries

The general gate is opt-in for non-SQL deliveries. It reads GitHub when the
coordinator runs ci-sync. It does not publish, poll, start an external job,
purchase model calls or accept a task. Under an active [project mandate](AUTOPILOT.md)
the orchestrator also reads the result of a tracked build and may accept that
exact revision after a pass. With GitHub connected in Settings, the mandate also
uploads the delivery, its manifest and the standard check in scripts/delivery-gate,
so the manual steps below are not needed. That upload can also hold acceptance checks
in ci/acceptance.json. Their fingerprint is part of the manifest, so an earlier pass
without them, or with other checks, does not count. Use project:ci for migration 002.

## Prepare one reviewed delivery

Use an active project linked to a private GitHub repository owned by the
intended account. The worker must be idle and the task waiting for review
with accepted parents. Check that the repo can run this contract before
opting in. Tracking locks acceptance until a verified success.

    node scripts/board.mjs ci-track PROJECT TASK

Include the exact JSON output as ci/delivery.json in the target commit.
Use the paths from the worker receipt and preserve file bytes including
line endings. Do not include office state or credentials. The gate hashes
the remote files independently. Generate a new manifest after each revision.
Publishing requires a separate owner decision for that revision.

## Workflow contract

Use .github/workflows/delivery-check.yml on the default branch. The example
below assumes a reviewed Node project with a lockfile and a test script.
Use a disposable runner, no deployment credentials, and no write permissions.
Adapt the commands to the target project. Keep the job and step names exact.
The project owner must review the workflow and what the tests actually cover.

    name: Delivery checks
    on: [push, workflow_dispatch]
    permissions:
      contents: read
    jobs:
      verify-delivery:
        runs-on: ubuntu-latest
        timeout-minutes: 15
        steps:
          - uses: actions/checkout@v4
            with:
              persist-credentials: false
          - uses: actions/setup-node@v4
            with:
              node-version: 22
          - name: Verify delivery
            shell: bash
            run: |
              npm ci --ignore-scripts
              npm run build --if-present
              npm test

## Import and resolve

Use the signed-in GitHub CLI with read access to the repository and Actions.

    node scripts/board.mjs ci-sync PROJECT TASK RUN_ID

Supply the latest completed default-branch run. The command checks the
repository, workflow, branch head, delivery digest, individual blobs, current
attempt, job and step. Ambiguous jobs, truncated lists and incomplete runs
stop the import. The result describes the last successful synchronization.
Sync again after any subsequent run and before accepting. No background
watcher refreshes it. A synchronization error does not replace prior evidence.

* Matching code failure: request a focused review with rework enabled.
  Preview the named author and reviewers, then authorize only the required
  calls. A new folder invalidates the earlier result. Each attempted provider
  repair consumes an attempt, including invalid replies. The company retry
  cap and existing revision cap both apply. At the limit, escalate to the owner.
* Infrastructure, QA, unknown or different specialist: inspect the linked
  investigation task. A repeated run does not create another task. No files
  change just because an investigation was assigned. Close it separately
  with evidence. A passing run still needs owner acceptance.
* Success: approve only after all required reviews and the test result refer
  to the same delivery. The worker refuses mismatched folders and stale inputs.

Only a fixed diagnostic goes to the worker. The failed job log is processed
in memory. Unavailable or oversized logs fall back to DevOps investigation.
No command printed in a build log is executed.

## Offline regression checks

    node --test tests/ci-diagnostics.test.mjs tests/delivery-ci.test.mjs tests/dependency-revision.test.mjs

Tests use synthetic GitHub responses and a mock provider in temporary projects.
They do not verify connectivity to a live repository or real model output.

## Local diagnosis only

In PowerShell, pipe a failed step log of up to 2 MiB into the classifier.
This read-only preview does not contact GitHub, create tasks or accept results.

    Get-Content -Raw .\failed-step.log | node scripts/ci-diagnostics.mjs
