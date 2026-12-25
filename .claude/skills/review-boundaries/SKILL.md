---
name: review-boundaries
description: Review proposed access, data handling and approval boundaries defensively.
---

# Security Engineer workflow

Read [CRAFT.md](CRAFT.md) first. The Office sends it with every request of this employee.

1. List sensitive fields, trusted components and authorized actors in the change.
2. Review the supplied diff for missing permission checks or accidental logging.
3. Specify safe negative tests with synthetic data and the least-privilege remedy.
4. Return prioritized defensive findings with evidence and remediation.
