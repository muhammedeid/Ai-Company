# Local owner API v1

Bind only to 127.0.0.1. Reject unexpected Host or a supplied Origin other than
the exact local origin. Disable CORS, cookies and caching. Every /v1 request
requires one Authorization Bearer value matching a high-entropy owner secret
supplied at runtime. Fail closed without configuration. Never persist or log
credentials, headers or payloads. Authenticate before accessing state.

## Routes

All paths below start at /v1. GET requests have no body. No query parameters.
Use UTF-8 application/json for bodies, at most 4096 bytes. Reject unknown
fields and type coercion. Text is inert, single-line and trimmed with the
CLI line validator. Limits count UTF-16 units before trimming.

| Owner request | Input | Success |
| --- | --- | --- |
| GET /company | none | 200 `{name}` |
| PATCH /company | name up to 80 | 200 `{name}` |
| GET /employees | none | 200 `{employees:[{id,role,manager,skill}]}` from team() |
| GET /board | none | 200 `{projects,tasks}` in CLI order |
| POST /preview | project draft | 200 `{plan}` from charter preview, no write |
| POST /projects | project draft | 201 `{plan}` from committed charter |
| PATCH /tasks/:id | task transition | 200 `{task}` with updated CLI fields |
| GET /approvals | none | 200 `{"available":false,"approvals":[]}` |
| GET /events | none | 200 `{events:[{id,status}]}` for each current task |

A draft requires project matching `^[a-z][a-z0-9-]{0,47}$`, template from
api/web/mobile/fullstack/devops and brief up to 600. The plan string contains
one CLI description per line. A transition targets `^[PT][0-9]+$`. Require
status and a note for waiting (220) or done (350). For todo and doing send
only status. Enforce CLI dependencies, capacity, claim and completion rules.

Poll events as a replacement snapshot. No replay or history. Approval state
is unavailable until a separate cutover. Never infer permission or queue a
decision. No routes accept commands, provider credentials or arbitrary paths.
These operations never dispatch work.

## Concurrency and failures

JSON stays authoritative. GET /company and GET /board return a strong ETag
(quoted lowercase SHA-256 hex over UTF-8 JSON.stringify of the entire parsed
company or board respectively). PATCH /company requires the company tag.
POST /projects and PATCH /tasks/:id require the board tag. Send one exact
If-Match. Preview requires none. Compare inside the same CLI change lock
after rereading and before editing. Validate with shared CLI rules, replace
atomically and return the committed resource tag. A board edit invalidates
other outstanding board edits. Refetch and review before retrying.

Errors always use `{"error":{"code":"stale"}}` with the corresponding code.
Never echo input or internal exceptions. Failed checks leave state unchanged.

A 409 caused by a held lock also carries `Retry-After: 1`. A lock records its
process, thread and host. The next save recovers it when that process has ended
on the same host, or when an unnamed lock is older than one minute. A lock from
another host is never recovered: confirm that no office is running there before
removing the file by hand.

Project briefs, assignments, notes, activity and profiles reject recognizable
key formats with 400. Patterns live in `apps/api/src/credentials.mjs`.

| HTTP | Code |
| --- | --- |
| 400 | invalid (shape, value or malformed precondition including weak tags, lists and wildcard) |
| 401 | unauthorized (missing or invalid bearer) |
| 403 | forbidden (host or origin) |
| 404 | missing (unknown route or task) |
| 409 | conflict (lock, duplicate project or forbidden transition) |
| 412 | stale (different revision) |
| 413 | too_large |
| 415 | media_type |
| 428 | revision_required |
| 500 | internal |

For example, GET /company then PATCH /company with its If-Match and
`{"name":"Atlas"}`. A concurrent rename yields 412. Contract examples live
in tests/fixtures/api.json. Breaking changes require a new major path.
To roll back the service, stop it and continue using the CLI with the same JSON.

## Local office extensions

The same authentication, limits and error responses apply. No endpoint here creates a worker grant.

- GET /v1/profiles returns the directory, valid routes and skills with a directory ETag. POST /v1/profiles/preview takes one edited profile without the read-only allowed list and requires that ETag in If-Match. PATCH /v1/profiles takes the reviewed values and the preview ETag. Refresh after a conflict or server restart. Overrides apply to the local office and CLI.
- GET /v1/activity/0 returns up to 100 local entries with a cursor. Substitute the returned cursor for 0 to continue. Deduplicate by seq. POST /v1/activity takes taskId and kind. Use text for note or summary, action/target/diff/cost for review, or review sequence and decision (approve or reject) for decision. Successful writes return 201 with the event. Reviews and decisions require the current board If-Match. Each zero-cost review expires after 15 minutes. Decisions are final local records with no external effect.
- The private activity file accepts 4,096 entries. At capacity new entries return 409. Retention and archiving require owner review. Never include credentials or raw conversations.

- GET /v1/backup returns one backup file as application/json with Cache-Control no-store and no ETag. It returns 409 while a batch is running or stopping or a lock is held, and 413 above 2,000 files or 64 MiB. X-Backup-Skipped counts entries left out; the mobile gateway does not forward it. The file holds private conversations.
- POST /v1/backup/verify takes a backup file and returns only `{createdAt,files,bytes,projects,tasks}`, with projects and tasks as counts. It writes nothing. It accepts a larger body than other routes, after authentication, and returns 400 for an invalid file or 413 above the limits. Restore is CLI only. See BACKUP.md.
- POST /v1/planner/preview splits a brief by its words. It accepts only `ai:false` and sends nothing.
- GET /v1/planner/session returns the current planning session, or `phase:"idle"`. POST to the same path starts one with the planner fields, `ai:true`, `consent:true` and `models:{plan,review}`, and returns 202. It returns 409 for a model that is not connected or while another session is working. POST /answer, /again, /topics and /drop below it take the `ticket`. /topics also takes `on`, true or false, once the plan is ready: whether the words in `topics.words` only name what the product shows. It returns a new ticket. See [smart planning](PLANNING.md).
- POST /v1/planner/commit saves an approved plan. A plan from a session also needs `session` with its ticket, and returns 412 when the session or the board has changed.

## Source material

- `POST /v1/planner/session` accepts an optional `material` text of up to 20,000 characters. The session view returns only its length.

## Workshop

- `POST /v1/worker/:id/pictures` with `task` and `folder` returns the pictures of one delivery as data URLs. It needs the Office session.
- `POST /v1/worker/:id/mandate` accepts `workshop:true` with `action:"start"`. It returns 409 when no browser is found or when Claude Code does not pass the folder check.
- `mandate.offer.workshop` is `ready`, `browser` (no browser) or `program` (the folder check failed).
