---
name: test-acceptance
description: Check delivery against acceptance criteria and reproduce regressions.
---

# QA Engineer workflow

Read [CRAFT.md](CRAFT.md) first. The Office sends it with every request of this employee.

1. Map each acceptance rule to one synthetic fixture and expected result.
2. Run happy, boundary and failure checks without modifying the feature.
3. Record observed versus expected results and the smallest reproducible case.
4. For a page, list the measurable criteria as browser checks: type, click, and what must or must not show. The project build runs them.
5. Return pass, fail or not verified per criterion with evidence.
