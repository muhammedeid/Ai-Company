---
name: test-acceptance
description: Check delivery against acceptance criteria and reproduce regressions.
---

# QA Engineer workflow

1. Map each acceptance rule to one synthetic fixture and expected result.
2. Run happy, boundary and failure checks without modifying the feature.
3. Record observed versus expected results and the smallest reproducible case.
4. Return pass, fail or not verified per criterion with evidence.
