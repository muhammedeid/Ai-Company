# Owner workspace

Open the project board first. Use the company name from data. Default to Arabic
RTL and offer English LTR and light or dark themes. At 360 px stack controls,
status groups and cards in reading order. Open detail as a full screen. Keep the
primary action visible above the safe area with enough scroll padding to expose
focused fields. On desktop put navigation at the inline start, then the board
and a detail pane.

Use DOM order for Tab and screen readers. Start at the right in Arabic and the
left in English. Follow skip link, navigation, language and theme, then the main
controls below. Isolate IDs and costs with bidi markup. Focus the heading on
entry, the first invalid field on failure and the opener on return. Announce
status text politely, pair icons with words and use alerts for failed actions.

## Five journeys

Routes use the [local API](API.md) under `/v1`. Each row follows focus order.

| Screen | Controls and next action | Status and recovery |
| --- | --- | --- |
| New project | Project ID, template, brief, Preview (`POST /preview`), plan, Create (`POST /projects`). | Start with a blank draft. Show “Preparing plan” then “Ready for review”. Keep the draft on error. Edits invalidate preview. Disable Create until reviewed. Open the board on success. |
| Status | Project filter, New project, task buttons by status from `GET /board`. | Show “Loading board”, “No projects” with New project, or counts by status. On failure offer Retry. Waiting cards show the reason and link to blockers. |
| Task detail | Select by ID from the board, inspect dependencies and evidence, choose status, enter required note, save via `PATCH /tasks/:id`. | Show “Loading task”, “Task missing” with Back, or current status. Link unfinished prerequisites and disable blocked starts. Require a waiting reason or completion evidence. On conflict reload and review. Announce the saved status. |
| Team and settings | Choose staff from `GET /employees`, inspect reporting line and skill. Preview profile changes before Save when supported. Read and rename via `GET /company` and `PATCH /company`. | Show “Loading team”, “No staff” or Retry. Mark unsupported edits read-only. Show pending changes while awaiting review. Confirm a saved rename without changing IDs. |
| Approval | Open review from task, inspect action, target, cost, diff and revision, then decide only when supported and connected. | Show “Checking reviews”. `GET /approvals` returns unavailable. Distinguish this from “No pending reviews”. Disable decisions when unavailable, offline, stale or submitting. Reload before reconsidering. Show “Recorded” only after confirmation. |

Use the exact board ETag from before preview for creation and from the displayed
board for transitions. Use the company ETag for rename. Send each in If-Match.
On stale data keep draft edits, refetch and require a fresh review.

## Walkthrough and gaps

Preview a web project named `catalog`, read the plan and approve creation by
choosing Create. Open its first eligible task. If review is needed, record the
reason as waiting and inspect Approvals. Stop at “Unavailable” in v1. A future
local decision must apply only to the displayed action and revision. Never
queue decisions or dispatch work.

Missing from v1 are full profile reads, profile preview/save and synchronization,
thread and manual meeting summary reads/writes, pending review details and
decision submission. `GET /events` replaces current statuses. Cursor resume,
history and unique event IDs need a new contract. Label fixtures as local demos.

## Usability checks

- At 360 px and desktop, reach every action by keyboard in both directions.
- Check visible focus, labels, 4.5:1 normal text contrast and 3:1 control contrast in both themes.
- Exercise empty data, failed preview, dependency blocking, stale edits and offline review.
