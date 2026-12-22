# Smart routing and workload

## Preview a batch

In Projects → Rooms & deliveries, open Runs & deliveries, keep Smart (the default) and preview before approving. Review each
recipient, payload, dependency excerpt policy and maximum number of calls.
The Claude cap counts planned calls in this batch. It cannot read a subscription
balance. Antigravity and the shared Instinct bot have separate opt-ins.

Workload balancing is off by default. It orders adjacent ready to-do tasks by
the number of in-progress tasks for their assigned specialist across projects
plus new tasks already admitted for that specialist in the current batch.
Ties follow board order. Saved replies and rejected rows add no new load.
Existing work, receipts and unsatisfied dependencies break a group. Assignment,
permissions and execution concurrency stay unchanged. The preview reports
counts without other project names. A changed plan requires a fresh preview.

## Interpret the measurements

Settings shows eight historical synthetic responses. Each score counts test
cases for one response. Times are host observations. The opt-in CI comparison
uses the two local probes for matching routine or implementation tasks only.
The [classifier grading run](https://github.com/muhammedeid/Ai-Company/actions/runs/50160472479)
verified 67 cases for each of two submissions. It supplies descriptive evidence
only. No model was measured repeatedly on that exercise.

## Verify without a live request

1. Open Settings and expand Benchmark history in English and Arabic.
   Confirm three exercises and eight responses. Check narrow screens.
2. Use synthetic tasks for two specialists. Give the first specialist another
   in-progress task. Compare Smart previews with balancing off and on.
   When both tasks are ready and adjacent, the less busy specialist goes first.
3. Check the call cap, original owners and prerequisites. Do not approve.
4. A Smart batch that detects private context on a shared route must hold it.
   Detection is heuristic. Never submit confidential material to the shared bot,
   including through manual routes.
