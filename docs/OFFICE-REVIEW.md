# Office review and improvement log

Branch `Devopus5.6`, started 2026-12-22 from `441d7ee`. The first three sections record the state **before** any change. [What changed](#4-what-changed-on-this-branch) is updated as work lands.

Evidence: 307 passing Node tests, a disposable copy with two synthetic projects, desktop and phone screenshots in both languages, and an in-process API timing run. No live provider was called.

## 1. Problems found

### Defects (reproduced)

| ID | Severity | Problem | Evidence |
| --- | --- | --- | --- |
| D1 | High | **Open task room** is missing on phones. `.office-link {display:none}` was meant for the header only. | `office.css:52`. Computed `display:none` at 390, 600 and 700 px. |
| D2 | High | A process that dies while saving leaves `tasks.json.lock` behind. Every later save fails until someone deletes the file by hand. | Lock file present, `PATCH /v1/tasks/T002` returns 409. Lock absent, the same call returns 200. |
| D3 | Medium | That failure tells the owner to check the project ID and capacity, which is not the cause. | `App.tsx` maps every 409 to one message. |
| D4 | Medium | A GitHub-token-shaped value is accepted and stored in a project brief. The credential patterns are copied in five files and differ. | Synthetic `ghp_` value, `POST /v1/workspace/:id` returns 200. |
| D5 | Medium | The same patterns reject ordinary words. `sk-` has no left boundary, so `risk-assessment` and `task-management` look like keys. | Pattern inspection, covered by a regression test. |

### Usability

| ID | Problem |
| --- | --- |
| U1 | No screen answers "what do I do now?". The suggestion exists (`next-step.mjs`) but is collapsed inside CEO Office. |
| U2 | Six top-level pages, three of them (Board, Projects & rooms, Office) are doors to the same work. |
| U3 | Three different ways to create a project, with no hint which to use. |
| U4 | Opening run management on a project shows 30 buttons and 18 fields at once, including expert options such as CI classification. |
| U5 | An employee is labelled "Working" when the board says In progress, even if no provider has replied. This contradicts the kickoff rule in `CLAUDE.md`. |
| U6 | With no AI connected, **Start task** looks ready and leads to a dead end. Nothing guides setup. |
| U7 | In a task room the illustration takes the prime space and the conversation sits below it. |
| U8 | Large building illustrations push the board below the fold and compete with the pixel-art identity. |

### Maintainability

| ID | Problem |
| --- | --- |
| M1 | `apps/api/src/worker.mjs` (666 lines) and `rooms/Worker.tsx` (371 very long lines) mix planning, execution, review, CI and display. |
| M2 | SQLite storage, task-manager, orchestrator, approvals, model-router and integrations are tested, but the running app does not import them. The app has a second Claude adapter of its own. |
| M3 | `scripts/connect-*.mjs` and `optimize-board.mjs` edit source files by text replacement. They are one-off migrations that already ran. |
| M4 | CI runs on pushes to `main` only, so a branch gets no automatic check. |
| M5 | The browser check is one 750-line script that runs only on hosted CI. |

### Security and performance

- Good: loopback only, exact Host and Origin checks, one-use pairing code with five attempts, constant-time comparison, strict CSP, sandboxed HTML preview, tool-free Claude calls, explicit consent per call. `npm audit` reports 0 vulnerabilities.
- Gaps: D4. The owner token has no idle expiry. Board, rooms and chat are local plaintext, as documented.
- Performance is not a concern at this scale. With 2,000 tasks, board read p50 is 3.8 ms and save p50 is 13 ms. The web bundle is 140 kB gzipped.

## 2. Suggestions

1. Fix D1 to D5 with a regression test each.
2. Make Home the first page: one next step, items needing the owner, recent deliveries.
3. Reduce the main menu to Home, Projects, Team, Settings.
4. Offer Economy, Balanced and Quality for runs. Keep the rest under Advanced.
5. Put the conversation first in a task room and keep the scene as identity.
6. Use status words that match evidence.
7. Split the worker by responsibility after the UX settles, then connect or remove the unused packages.

## 3. Features that should be built

| Priority | Feature | Why |
| --- | --- | --- |
| Must | Guided first run: connect AI, describe the project, approve the first task | A new user must reach a first delivery without the README. |
| Must | Backup and restore from Settings | All work lives in one ignored folder. Losing it loses everything. |
| Must | CI on branches and pull requests | Problems should surface before `main`. |
| Should | Notifications when a batch finishes or a review waits | The owner can close the tab during a run. |
| Should | Usage view per project and provider | Limits count calls today. Nothing shows the trend. |
| Should | Idle lock with a configurable timeout | The session stays open as long as the tab does. |
| Should | Project search across tasks, rooms and deliveries | Finding an old decision needs opening each room. |
| Later | Export a project as one reviewed bundle | Simplifies hand-off outside the office. |
| Later | GitHub and Azure DevOps sync (P25, P26) | Already planned. Needs approval boundaries first. |

## 4. What changed on this branch

Work in progress.
