# Offline harness comparison

Run `node scripts/harness-bench.mjs --check` for a single readiness check. It runs the targeted tests, checks the reference and negative controls locally, prepares the three briefs and attempts the Docker probe. It never runs submissions. A HOLD after offline controls means the grading environment remains unavailable. The offline score belongs to the bundled reference, not to an agent.

Run `node --test tests/harness-bench.test.mjs` for the grader checks.
Run `node scripts/harness-bench.mjs --prepare` to generate identical synthetic briefs under .local/harness-bench-v1.
Run `node scripts/harness-bench.mjs --probe` with a trusted local node:22-alpine image and a local Linux container engine. This also prepares the briefs. No pulls, sign-ins or model calls are performed.

The probe checks the existing Docker policy, then starts separate containers for the reference implementation and an empty function. Expect 67/67 and 33/67. Each container checks that the prior submission file is absent. An unsuccessful probe blocks scoring. No result grants permission to run a live agent.

## Human-reviewed pilot only

Use a separate disposable environment for each agent. Supply only its TASK.md. Never give an agent this checkout, the evaluator, host credentials or a Docker socket. Use identical budgets and record model versions, elapsed time, usage and any manual intervention separately. Comparing different models measures the whole configuration. To isolate harness effects use the same model and settings across runs.

After inspecting each synthetic submission, put the reviewed solution.cjs under its assigned directory (claude-code, antigravity or freehand). Run `node scripts/harness-bench.mjs --score-reviewed` only for trusted, reviewed submissions. Docker is not a security boundary for hostile code. No model execution is included. The local report records hashes, the image ID and case counts, not submitted code or raw outputs. Track labels are manual and do not authenticate authorship.

The groups cover invalid input, line numbers, ordering, token boundaries and output privacy. The answer key stays on the host. Known synthetic privacy markers in output invalidate the submission. This checks the response format, not general data security. Scores are functional evidence only and do not change production routing.
