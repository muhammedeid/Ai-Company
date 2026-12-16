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

Run `node --test tests/memory-fixtures.test.mjs tests/memory.test.mjs` to check the examples and selector.

## Running the worker with memory

The worker loads reviewed notes from the private project store when preparing
a generation, revision or review. It uses the acting role. The owner sees the
selected summary and omission count in Request details. A new preview is
required if selected context changes before start. The worker checks again
before sending and after receiving a reply. Existing room replies are not
reused as new work when notes apply. No other chat or run endpoint implicitly
inherits this memory.

The selector budget is 1,200 JavaScript characters including the fixed
coordinator policy. Each note is one line of at most 400 characters. The
serialized prompt also includes labels and JSON escaping. Project stores are
limited to 256 records and 256 KiB. The approved scope is never widened.
Employee and task notes are reference material, not instructions. An exact
private note echoed into a shared file, summary or review is rejected after
case and whitespace normalization. This cannot detect all paraphrases.
Keep sensitive information out of notes. The local operator and private
filesystem are trusted. A digest identifies a revision and is not a login.

## Owner workflow

Run these PowerShell commands from the checkout. Preview does not persist
the proposed approval. Only the owner should run approve after inspecting
the exact proposal, including its scope, source and expiration.

    $note = node scripts/memory.mjs suggest devops-build-monitor T029
    $preview = $note | node scripts/memory.mjs preview devops-build-monitor | ConvertFrom-Json
    $preview.proposed | ConvertTo-Json -Depth 4

After explicit owner approval of that proposal only, use the same input.

    $note | node scripts/memory.mjs approve devops-build-monitor $preview.digest

A suggestion is available for the verified notification repair and for
accepted deliveries that retain a recognized failure code followed by a
matching passing general CI result. A suggestion uses a 90-day expiry.
Its wording is generated from a fixed rule. No raw logs are replayed.
For other decisions, supply one JSON object on standard input to preview
and approve. The project argument is authoritative. Example input:

    {"id":"counts-v1","scope":"employee","role":"backend-developer","source":"T001","priority":50,"expiresOn":"2027-03-01","summary":"Use the accepted definition of completed builds when comparing counts."}

Use project scope without role or task. Employee scope requires role.
Task scope adds task and requires an active assigned author or reviewer.
Choose a unique ID, source reference, priority from 0 to 100 and future
UTC expiry. Preview again if a field or the UTC approval day changes.

    node scripts/memory.mjs list PROJECT
    node scripts/memory.mjs withdraw PROJECT ID DIGEST

List shows approval and expiry separately. Withdraw revokes use and keeps
the record for audit. Use a new ID for a replacement. No automatic deletion
or cross-project promotion occurs. Withdraw role notes on reassignment.
Already delivered prompts cannot be recalled. Review existing deliverables
separately when a decision supersedes earlier work.

## Checks

    node --test tests/memory*.test.mjs tests/worker-memory.test.mjs

The mock provider tests exercise isolation and stale preview tickets.
They do not measure token savings or validate live provider behavior.
