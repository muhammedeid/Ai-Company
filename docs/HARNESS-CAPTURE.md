# Restricted provider comparison

Compare one restricted Claude Code Sonnet response and one Antigravity Gemini 4 Hydrogen Medium plan response. The models differ, so this does not isolate harness effects. FreeHand remains disabled. No production routing changes result from this experiment.

1. Run `node --test tests/harness-capture.test.mjs tests/harness-bench.test.mjs tests/isolation.test.mjs`.
2. Preview with `node scripts/harness-capture.mjs`. Use `node scripts/harness-capture.mjs --collect` for both routes or append `claude-code` or `antigravity` for one. Confirm available quota and disabled extra usage before each SEND. Enter stops. Only the synthetic brief and response instructions are supplied.
3. Receipts stay under .local/harness-bench-v1 in the corresponding route folder. The exclusive attempt marker survives failure. Resolve usage before authorizing another round. No automatic retry. Time measures the adapter call. Billing is unknown.
4. Run `node scripts/harness-capture.mjs --score` with the owner GitHub CLI session. Review the entire displayed code. Stop for any non-synthetic data, imports, side effects or unexpected behavior. SCORE submits sources and metadata to GitHub as workflow inputs. Treat inputs as visible to repository collaborators. Never submit credentials. Check Actions before resubmitting.
5. Compare receipt hashes and the per-category results in the workflow log with the [benchmark protocol](HARNESS-BENCH.md). Identity and timing are self-reported. Hashes check consistency, not authenticity.

The manual workflow reads the event file directly. Do not interpolate inputs into shell commands. Docker controls do not make hostile code safe. Submit trusted, reviewed solutions only.
