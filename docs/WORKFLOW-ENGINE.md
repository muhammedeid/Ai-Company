# P7 decision — keep the Office worker

Keep Office as the execution engine. Add no LangGraph production dependency.
Reopen this decision only for a concrete unmet need, such as cross-host
checkpoint recovery or a reproducible workflow failure.

## Evidence

Local synthetic API pilot on db9357b. Each pair is Office alone followed by
Office with LangGraph.js 1.8.1 coordinating approval. One sample per path.

| Scenario | Mock calls per path | Elapsed ms | Peak RSS KiB |
| --- | ---: | ---: | ---: |
| Reopen after interrupted dispatch | 0 | 351 / 333 | 58816 / 110408 |
| Provider failure and approved recovery | 2 | 3511 / 3248 | 70712 / 114288 |
| Initial failure plus two authorized retries | 3 | 3820 / 3755 | 70604 / 114904 |

The first row counts calls after recovery only. The terminated process
recorded one mock dispatch. The pilot also exercised a zero budget, denial,
changed scope, expired tickets and duplicate starts. Office provided disk
persistence in both paths. MemorySaver covered approval within one process.
No live providers, independent LangGraph persistence or distributed workers
were tested. Timings exclude startup and are insufficient for speed claims.

## Regression

Run the worker suite with Node 22 and installed workspace dependencies.

    node --test tests/worker.test.mjs

The interruption test exits a disposable child with code 71. Reopening twice
must retain pending status and prevent both normal Smart dispatch and focused
recovery. Check the provider's own activity before deciding how to handle any
uncertain result. This test does not guarantee exactly-once external delivery.
