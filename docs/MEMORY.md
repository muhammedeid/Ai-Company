# Worker memory

The coordinator supplies reviewed records and an authorized assignment. Only trusted
company policy can supply company constraints. Never accept scope or approval
from a worker prompt. Store only short, reviewed summaries and reference IDs.
Reject raw chat, credentials and session data before storage.

| Scope | Required match | Retention |
| --- | --- | --- |
| Company | All assignments | Until superseded |
| Project | Project | Until project closure |
| Employee | Project and assigned role | Until reassignment |
| Task | Project, role and task | Until task closure |

Withdraw closed or superseded records before selection. Missing identifiers deny
access. Reusing a role or task ID in another project grants no access.

## Corrections

Record the source reference, owner approval, date, narrowest scope and expiry.
In the synthetic fixture, review synthetic-owner-review-01 approved P1 for
orchard only on 2026-01-01. Stop serving it on 2027-01-01 UTC even if deletion
is pending. Obtain separate owner approval for the exact record and revision
before deletion. Record the decision and remove approved copies and indexes.

## Selector contract

Use each case in tests/fixtures/memory.json as select(records, query).
Include only approved, matching records active on the UTC date asOf.
Return only { summary, omitted }. Put company constraints first, then other
records. Within each group sort by descending priority then ascending ASCII ID.
Join summaries with one newline. Keep the longest whole prefix within maxChars
(JavaScript string length including newlines). Count only eligible dropped
records. If mandatory constraints cannot fit, reject the assignment.

For orchard/editor/labels at 40 characters expect two omissions and exactly

```text
Ask before publishing.
Use metric units.
```

Run node --test tests/memory-fixtures.test.mjs from the repository root with
Node.js. Local execution is not verified. If the budget case fails, check the
newline and trailing whitespace. Fixture checks cover examples only. Verify
the selector separately in P17.
