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
| Must (done, restore is CLI only) | Backup and restore from Settings | All work lives in one ignored folder. Losing it loses everything. |
| Must | CI on branches and pull requests | Problems should surface before `main`. |
| Should (batch part done) | Notifications when a batch finishes or a review waits | The owner can close the tab during a run. |
| Should | Usage view per project and provider | Limits count calls today. Nothing shows the trend. |
| Should | Idle lock with a configurable timeout | The session stays open as long as the tab does. |
| Should | Project search across tasks, rooms and deliveries | Finding an old decision needs opening each room. |
| Later | Export a project as one reviewed bundle | Simplifies hand-off outside the office. |
| Later | GitHub and Azure DevOps sync (P25, P26) | Already planned. Needs approval boundaries first. |

## 4. What changed on this branch

Updated 2026-12-24. Board tasks T019 to T065. To try the branch, follow [Try the office](TRY-IT.md). The first part below records T019 and T020. [Second round](#second-round-t021-and-t022) records the rest.

### Defects

| ID | Change | Evidence |
| --- | --- | --- |
| D1 | The header rule no longer hides links inside dialogs. Opening a room on a phone also scrolls to it. | Browser check at 360 px: the button is visible and the room lands in the upper half of the screen. |
| D2 | Locks record process, thread and host. The next save recovers a lock only when its process has ended on the same host, or when an unnamed lock is over one minute old. A leftover temporary file no longer blocks a save. | `tests/lock-recovery.test.mjs`, including a writer killed with SIGKILL. Live, foreign-host and other-thread owners keep their lock. |
| D3 | A held lock returns `Retry-After` and has its own message in the app. | `tests/credential-routes.test.mjs` covers the header. The message text has no automated check. |
| D4 | One credential screen in `apps/api/src/credentials.mjs` replaces five copies. It now also covers project creation, assignments, notes, activity and profiles. | Synthetic keys are rejected on six routes and the board file is unchanged. The profile route has no test of its own. |
| D5 | Key prefixes need a left boundary. | `risk-assessment` and `task-management` are accepted in tests. |

### Usability

| ID | Change |
| --- | --- |
| U1 | New Home page. It shows one next step with its employee, then the queue, project progress and recent deliveries. Owner decisions rank first, then open work, then new work. |
| U2 | The main menu went from six items to four: Home, Projects, Team, Settings. Tasks, Rooms & deliveries and Decision log are views inside Projects. |
| U3 | **New project** is the single main entry. Fixed templates are a secondary link. An empty project is under **More**. A free project ID is filled in. |
| U4 | Economy, Balanced and Quality replace the run form. Every earlier option is under **Advanced settings**. The default limits did not change. On the same page the visible controls went from 30 buttons and 18 fields to 23 and 6. |
| U5 | "Working" became "Task open". |
| U6 | An empty office shows three first steps. With no AI connected, the room offers **Connect an AI first** instead of **Start task**, and setup instructions open by default in Settings. |
| U7 | The conversation and composer come before the illustration. |
| U8 | The building illustrations are gone. The pixel employees are the only illustration style, including on sign-in. |

### Checks

- `npm test`: 321 passed, 0 failed (307 before). Mobile unit tests: 3 passed.
- Type check, web build and `npm run check` passed.
- The full browser check passed in local Chromium. It ran from a disposable copy with the hosted-runner guard removed, because the original runs only on hosted CI. The repository keeps the guard. The script now also covers Home in both directions from 320 to 1360 px, the presets and phone access to a room.
- Overflow: the existing case with 50 rooms was rerun in both directions.

### Not verified

- Project files from Instinct or Antigravity. A live Claude task and one chat reply from each passed later, see T026. The browser check uses a local stand-in.
- Windows, Safari and Firefox.
- Hosted CI for this branch. It runs only on `main` (M4).
- Independent review. The change was reviewed only by its author.

### Known limits

- A lock left by another host, for example after a container is recreated under a new name, still needs manual removal.
- A crash during lock recovery itself can leave a `.recovery` file that must be removed by hand.
- Key screening finds known formats. It cannot recognize every secret.

### Second round: T021 and T022

| Change | Evidence |
| --- | --- |
| A saved employee picture is now drawn as the character's head: a stepped pixel outline on the same grid, with no pixel hair or ears showing behind it. It applies to Home, Team and meetings. | Screenshots at 1440 and 390 px in both languages. The browser check asserts that the drawn head is gone. |
| The Home scene shows one whole window, the clock and the shelf. Before, both windows were cut at the edges. | Same screenshots. |
| A message appears on any page when a project batch ends, with a button that opens its runs. The tab title is marked. A system notification is optional and off by default. It carries the project name only. | `tests/batch-alerts.test.mjs` and the browser check. |
| **Settings** downloads one backup file and checks an existing one. `scripts/backup.mjs` restores it with the office stopped: dry run by default, safety copy first, rollback if a write fails. See [BACKUP.md](BACKUP.md). | `tests/backup.test.mjs`, a restore into a second office with identical files, and a path-escape file that was refused. The browser check downloads, checks and rejects a changed file. |
| Settings uses two columns on wide screens. | Measured from 320 to 1440 px in both directions with no horizontal overflow. |

The combined review found one defect before release: a backup was refused when `company.json` lacked an ID or a retry limit, although the office runs without them. It is fixed and has a regression test.

Not verified: a real system notification, real employee photos, restore on Windows or macOS, a backup close to 64 MiB in a browser, and power loss during a restore.

Known limits:

- Alerts need an open tab. A batch started from another device after sign-in is not noticed.
- Anyone signed in as the owner can download the whole backup, including through the gateway. This stays open because the owner decided that desktop and phone use the same hosted Office. The file is unencrypted.

### Owner correction: T023

- The rounded Home card cut one side of the office picture. The picture now has its own straight, even frame inside the card on wide and phone layouts. The browser check measures the frame in both directions from 320 to 1360 px. The rule is recorded in `CLAUDE.md` and the `implement-view` skill.
- On phones the **New project** button no longer drops to a second row at 390 px. At 320 px it still wraps.
- Every main page was opened at 390 px in Arabic light and English dark. None scrolls sideways and every visible button, menu and field is at least 36 px high. This was browser emulation, not a physical phone.

### Clean checkout journey: T024

A fresh copy was installed and started with the documented commands, then used through the browser: an Arabic project, a pasted reply, a page refresh, a backup, deletion of the private data and a restore. Problems found and fixed:

- A refresh or lock forced an Office restart, because each sign-in code works once. Pressing Enter in the terminal now shows a new code. No web request can create one, and signed-in devices stay signed in.
- Arabic task titles could end in the middle of a word and appeared in the wrong order in the room header.
- The meeting, team and sign-in pictures had the same rounded cut as Home. All scenes now share one straight frame.

The journey ran on Linux without an AI provider. Windows and live AI replies are not verified.

### Full project trial: T025

Office tests run 51343627476 passed for revision 7ebf973 on Ubuntu and Windows.

One synthetic Arabic project then went from brief to four accepted deliveries in a fresh clone on Linux. A local stand-in replaced Claude, so model quality and real quota are not verified. The four tasks used 11 requests: one kickoff, one revision, two rejected-draft reviews, three output tasks and four further reviews. Malformed replies were rejected without saving a file or a vote.

- Fixed: a delivery waiting for review had only a disabled button. It now offers a local preview of the team review, or of the revision after a rejection. Sending still needs consent. The button is hidden when the task is on hold for another reason.
- Fixed: task numbers and Arabic titles appeared in the wrong order in deliveries, and some labels were joined without a space.
- Fixed later in T028: a local plan could assign Instinct or Gemini when they were not connected, without a warning.
- Open: a delivery can be accepted without opening its files.

### Live Claude task and launcher repair: T026

- Defect introduced on this branch: `office-portable.mjs --check` and `--setup` stopped because an edited App.tsx no longer matched their exact text. They now look for the connection itself, and a test runs both connection checks on the current source.
- `npm start` runs without AI and now says so. `npm run start:all` starts Claude, Instinct and Antigravity together. An unknown launcher option prints usage.
- On the owner's Windows computer at revision 7ebf973, one synthetic task ran with real Claude through the office routes: one page in 21 seconds and two approving reviews in 26 seconds, three requests in total. The delivery waits for owner acceptance and has not been opened in a browser.
- One synthetic chat message each then succeeded on the same computer: Instinct in 27.6 seconds and Antigravity (gemini-4-hydrogen-medium) in 11.9 seconds. File tasks followed later, see below.
- The Instinct reply came close to the 30 second limit of the Office, so longer tasks would have failed. The limit is now 120 seconds (T027). A longer live Instinct task is not verified.

### Plan connection warning: T028

- The plan review now lists each task whose AI is not connected or is connected with another model. One button moves these tasks to connected models and asks for approval again. It never chooses the shared Instinct bot.
- A task room now selects the planned Antigravity model when exactly that model is connected. Before, the owner had to choose it every time.
- The warning reads the launch settings. It does not check login or quota.
- Checked with no provider, Claude only and all three providers enabled, using local stand-ins, in Arabic and English at 390 and 1366 pixels.

### Fewer reviews for ordinary tasks: T029

- Owner decision on 2026-12-23: ordinary code needs one review when a test task follows, and ordinary test or review reports need none. The exact rule is in README.md under team reviews. It is enforced by the server.
- A button adds the skipped reviewer to one delivery. It can be cancelled before that reviewer answers.
- The same four-task project took 5 requests with local stand-in replies and no rejection. The old rule needed 8 by count.
- Trade-off: a gap that only QA would notice can appear after the page was accepted. In the earlier trial QA, not the code reviewer, found the missing error state.
- The risk check reads words. A sensitive task described only in ordinary words gets the shorter review, so use the button for it.
- The rule also applies to deliveries already waiting when the Office is updated.

### Living 3D office and motion: T030

- Home opens on a 3D model of the company. Its state comes from the board, task rooms and saved run reports, never from a script that pretends to work:

| What you see | What it means |
| --- | --- |
| Typing with light above the desk | A provider run is active for this person's task |
| Standing beside a colleague's desk | A review of that colleague's work is running |
| Sitting in a meeting room | Members of an open task room. Who speaks is decoration |
| Standing in your office with a folder | A task waits for your decision |
| Notes on the wall | Number of tasks in each board column |
| Lights on the servers | Whether an AI is enabled, and whether a run is active |
| Walking to the sofa, coffee or table tennis | Free staff. Decoration only |

- Every label is a real button: your office, task board, AI settings, new project, meeting and each person. A person card opens the task or the chat. The ordinary menu is unchanged.
- Drag, arrow keys or the buttons move the view. The page still scrolls normally. One button stops all motion and is remembered.
- Motion stops for people who ask their device for less motion, and pauses when the page is hidden. A slow device loses shadows first, then motion. Without 3D support the earlier picture appears and every action stays.
- Pages crossfade, the selected menu item slides, and task cards travel between board columns.
- Titles use the bundled Alexandria font. The content policy now allows fonts from the Office itself only.
- The 3D code is a separate file of about 147 KB compressed, loaded after Home opens.
- The owner ran it on a Windows computer and reported that it works well. Not verified: a physical phone. Automated checks used software rendering.
- The links about external tools are answered in [External tools](EXTERNAL-TOOLS.md).

### Live file tasks from Instinct and Antigravity

On 2026-12-23, with owner approval, each provider received one synthetic page task through the running Office on Windows. The Office made one request to each, with no retry, fallback or review.

| Provider | Task | Time | Result |
| --- | --- | --- | --- |
| Instinct | Static coffee list | 28 seconds | One HTML file. Three items, right to left |
| Antigravity, gemini-4-hydrogen-medium | Counter with two buttons | 23 seconds | One HTML file. Increase, reset and keyboard work |

Both pages were opened in Chromium at 900 and 390 pixels. They had no script errors, outside requests or sideways scrolling. Each result is a single small sample, so it does not compare the providers. Larger tasks are not verified. The coffee list then received two Claude Sonnet reviews, both approved, and the owner accepted it during a guided session. The counter page still needs its two reviews.

### What a waiting task needs: T031

During the guided session the owner asked twice what a waiting task needed. The screen said only "Waiting for your decision".

- The person card now names the need, such as a team review, an approval or a change, with one sentence and a matching button.
- The board and task window show "Delivery ready" instead of an internal folder name. Their button opens the delivery itself.
- Reviewers are asked to write their reason in the language of the task title. Not verified with a live provider.
- [Comparison round 1](COMPARISON-P5.md) ran with six approved requests. Claude and Antigravity had equal scores, and Claude was faster.
- The owner wants an orchestrator that takes technical decisions and asks only about important ones. See the [mandate](AUTOPILOT.md).

### Project mandate, stage 1: T033

- One approval lets the orchestrator assign, review, revise and accept ordinary documents in one project, up to 30 requests and seven days.
- The project page shows its state, used requests, the decisions that need the owner with the reviewers' reasons, and a log of every step.
- Home and the living office stop asking the owner about work that the orchestrator still handles.
- It uses the existing GitHub Actions gate. A tracked build is watched, a compile failure goes back to its author, and code can be accepted only after a pass for the exact files.
- A separate code review found six defects. All are fixed and covered by tests or a screen check.
- Verified later, on 2026-12-23: a live project finished under a mandate with live providers and one passing GitHub Actions build. A live build failure under a mandate has not happened yet, so its return to the developer is tested only with a stand-in.

### From a mandate to finished products: T034 to T075, with T064

The board holds the evidence of each task.

| Theme | What changed | Tasks |
| --- | --- | --- |
| Builds and GitHub | Reviewed code goes to the owner's private repository and its build is read. A missed answer from GitHub is repeated once. A static site is ready for Cloudflare, with branch previews. | T037, T042, T049, T057 |
| Testing | Test defects return to the developer. The tester's checks run in every build, and now on this computer before it. Reports and code keep their own roles. What only hinders an automatic check is a note, not a defect. | T034, T038, T039, T063, T073 |
| Pages | Makers write real files in a workshop, see pictures of the page and improve it. The Office uses each page as a visitor does before a review. The owner can preview a page and keep examples of work they like. | T035, T043, T048, T062 |
| Planning | A plan starts from the idea instead of keywords, and can use the owner's own material. The owner can say once that a word such as deploy, or a name such as `checkout-api`, only names what the product shows. | T040, T041, T044, T045, T068, T072 |
| Who does what | The orchestrator chooses the maker by job, difficulty and a real record. Independent tasks run together. A defect that a reviewer names returns the work. Local models can join. Two developers never replace the same file. A guide or a report about protected work waits for the owner like its code. | T036, T052, T053, T054, T069, T074 |
| Small work | One page takes a short path: one maker, the Office's own free trial, and one independent tester instead of a review for every step. The plan says which path it takes and why, and the owner can ask for every review. | T067 |
| The owner's word | A change that the owner asks for ranks above older criteria, can be written at any time, and survives failed builds, pauses and stops. Earlier versions can come back. The decision card says what was tried and what is still open. | T046, T055, T056, T058, T059, T065 |
| Recovery and speed | The board and the delivery record repair themselves after a stop. Files of a cut session are kept. Rooms open faster. A browser that closes no longer stops the Office for five seconds, which had blamed a healthy page of another task. The second round goes on in the session of the first one, with the task still known. | T047, T050, T051, T060, T064, T075 |

Not verified:

- Whether the Office gives a better result than one chat with a strong model in general. The owner picked its page in one blind comparison on 2026-12-25 (T066, numbers in [the roadmap](ROADMAP.md)). In the second one, on the same day and with an equal limit of requests, the owner picked the single session. That is one each, so nothing is proven.
- Whether dividing the work between providers improves it. In that comparison nearly everything was done by Claude (T072).
- The hosted Windows and Linux run after commit `7e2c941`. That commit passed on both (run 51702802971). T064 and T075 came later, so the hosted run does not cover them. The live game ran them on the owner's Windows computer.
- The effect of T062, T063, T065, T068, T069, T072, T073, T078 and T079 on a live project. T064, T067 and T077 ran in one live project, a racing game, and one is no measurement.
- The last corrections of T062, T063, T065, T067, T068, T069 and T072. A separate reviewer read each part two or three times. What followed the last reading has tests, but nobody else has read it.

Found before the first game, on 2026-12-25: the Office pressed every button of a canvas game, reported no fault and kept only pictures of its menu, so its maker would have improved a page without seeing the play. It now starts a game, steers it and photographs it (T077). The short path also offers a limit of 5 requests.

Found in the first live game, on 2026-12-25. The game needed 10 requests with planning and one correction, and about 39 minutes of work. The first version alone took 25 minutes. Its maker saw the pictures of the play and corrected counters that covered each other on the phone, and the tester found that a new best score was lost on a refresh. Three faults were in the Office, not in the game (T078): a reviewer sent the tester's report back for one inexact number, the remark of a reviewer was lost when the game changed in the meantime, and the owner had no way to accept the report over such a remark once the requests were used up. With the new button the owner accepted the report and the game on the same day, and no further request was used. Whether reviewers now follow the narrower rule is not measured yet.

### Next

[The roadmap](ROADMAP.md) sets the order of work, the reason for it and the targets.
