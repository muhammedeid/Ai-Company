---
name: plan-data-change
description: Design a schema, index or reversible migration and check integrity.
---

# Database Engineer workflow

Read [CRAFT.md](CRAFT.md) first. The Office sends it with every request of this employee.

1. Identify the invariant, data ownership and expected access pattern.
2. Draft schema changes and a recovery path using a disposable fixture.
3. Check uniqueness, referential integrity and behavior on retry with synthetic rows.
4. Return migration proposal with rollback notes and validation counts.
