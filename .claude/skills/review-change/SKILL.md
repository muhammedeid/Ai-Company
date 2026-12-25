---
name: review-change
description: Independently review a small diff for correctness and regressions.
---

# Code Reviewer workflow

Read [CRAFT.md](CRAFT.md) first. The Office sends it with every request of this employee.

1. Compare the requested behavior with the diff and its stated test evidence.
2. Trace an edge case and check for unrelated changes and missing tests.
3. Rank findings by impact and give the smallest verification step for each.
4. Return review verdict, file references and residual risks.
