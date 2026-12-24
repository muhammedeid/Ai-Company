# AI Company

Use Node.js 22.13 or later from this folder. The board and simulation work without installing packages. The API and web build require the locked npm dependencies. The editable display name lives in [company settings](office/company.json).

![Project board](docs/screens/dashboard.jpg)

[Mobile board](docs/screens/mobile.jpg) · [Tablet board](docs/screens/tablet.jpg)

Search by task ID, title or owner and filter by state. On phones, use the bottom navigation to move between Home, Projects, Team and Settings. Home shows one next step and the deliveries waiting for you. Projects holds three views: Tasks, Rooms & deliveries, and Decision log. Theme and language persist on this browser. Pairing is still local to the computer running the office.

![Shared office on a desktop](docs/screens/office.jpg)

[Phone layout](docs/screens/phone.jpg) · Screenshots use a disposable test project.

## Back up your office data

Tasks, rooms, chats and project files live only on this computer. Download a backup from **Settings**, and see [backup and restore](docs/BACKUP.md).

## Private migration checks on GitHub

For the reviewed migration 002 delivery, use Node 22, the GitHub CLI and a personal GitHub login with private repository and workflow permissions. Check available hosted Windows minutes first. The office does not know your billing settings.

1. Run `gh auth status`. If needed use `gh auth login --web --scopes workflow`. Keep authentication in the CLI.
2. Preview locally with `npm run project:ci -- devops-build-monitor T029`. Review the three SQL files and migration notes for secrets and confidential data. Only these four files, the baseline, verifier, workflow and delivery manifest go to the private destination.
3. Run `npm run project:ci -- devops-build-monitor T029 --publish` to create a private repository named after the project in the signed-in account and link the board. The default baseline is a synthetic dbo.Project(Id INT) stub. This run cannot authorize acceptance.
4. For actual integration, supply the reviewed, self-contained prerequisite at `projects/devops-build-monitor/db/001.sql` inside the office checkout. Run `npm run project:ci -- devops-build-monitor T029 --baseline --publish`. The file must contain no credentials, database switches or SQLCMD directives. This mode relies on the owner supplying the correct baseline.
5. Watch the command output and the Actions summary. Refresh evidence in Team files. The command checks the push commit, job and check step. Repeating it with identical inputs checks the same commit. A new delivery requires fresh evidence. Local receipts assume a trusted workstation.

The Windows job creates a new SQL Server LocalDB instance, checks Project.Id, applies 002 twice, checks both tables, requires four PASS results, backs up, reverses, reapplies, retests and restores a marker. The suite exercises disposable data only. Review actual assertions and confirm compatibility with your target SQL Server edition before accepting. It supports the specified migration layout only.

## Run a project batch

Open **Projects → Rooms & deliveries**, select a project and choose **Runs & deliveries**. Pick Economy, Balanced or Quality. Every other limit is under **Advanced settings**. Keep the local office server running. The tab can close after you start a batch.

**Smart · per task** overrides the stored plan for one batch. It uses local rules on the role, title and acceptance criteria. Review choices before sending. No planning request is needed.

- Reuse saved replies first. Routine work uses Haiku when available. General implementation, planning and sensitive operations use Sonnet by default. Enable Opus only for critical work such as architecture or authentication.
- For non-confidential projects only, opt into the shared Instinct bot for routine tasks and implementation. It can receive the brief, room history and parent excerpts. Classification cannot detect all confidential data.
- The Claude cap defaults to two calls per batch across all Claude models. Zero prevents Claude calls. A task over the limit waits. The cap does not measure tokens, subscription balance or billing. There is no automatic retry or provider switch after approval.
- Use a small sprint goal, review the preview and inspect each handoff against acceptance criteria. Keep unverified changes in review until checks actually pass. A generated test plan is not a test run.

1. Try a limit of one with reuse enabled. Preview the task, input and call count. A saved reply from the assignee becomes Markdown (SRS.md for the analyst) with zero new provider calls. Verify the actual reply before confirming.
2. Review the generated files under `projects/<project>/generated/<task>-<uuid>/`. Each delivery is a separate draft. Review the content and acceptance criteria before finishing tasks in dependency order.
3. Preview the remaining work. Unavailable routes are skipped. To replace them, explicitly select a batch model. Allow dependent drafts only if unapproved work may inform the next task. Providers receive task context and limited excerpts from direct dependencies.
4. Confirm up to 16 tasks. The server works sequentially. A malformed file reply is reported per task. Independent approved tasks continue and downstream items wait for a valid delivery. Unsafe paths, changed inputs, storage or provider errors halt the batch. Eligible board tasks move to In progress while running. Draft work with unapproved dependencies shows progress in the worker only. Stop discards a pending reply but a submitted request may still count. After interruption, inspect the files and preview again. Recorded deliveries are skipped.

Open **Project files** to inspect team deliveries by task and imported snapshots by folder. Expand Disk location for the original path. Markdown headings, lists, tables and code have a reading view. Static HTML previews omit scripts, navigation and external assets. Use View source for the original text. Rich previews are limited to 120,000 characters.

The private journal lives in `office/memory/private/worker-<project>.json`. Keep it with the board, rooms and generated folders. Editing delivered files in place invalidates integrity checks. Copy files into your working tree after review. The worker never executes, merges or deploys generated code.

## Watch one tracked delivery

For a non-SQL delivery awaiting review in a linked private GitHub repository, run
`node scripts/board.mjs ci-track PROJECT TASK` once to require CI. This blocks
acceptance until matching evidence passes. The command prints the manifest.
Use your normal approved publication process to place it at `ci/delivery.json`
alongside the exact delivered files at their original paths on the default branch.
The repository must already have `.github/workflows/delivery-check.yml` with
job name `verify-delivery` and step name `Verify delivery` on push or manual dispatch.

After publication, with GitHub CLI signed in and the Office worker idle, run
`node scripts/board.mjs ci-watch PROJECT TASK`. The process checks the current
default branch revision up to 20 times with 15 seconds between checks.
It exits after one result or a hold. A changed branch or local delivery requires a
new watch. Stop with Ctrl+C. This is an explicit foreground command.
It reads GitHub and can update local task evidence or add an investigation.
It never publishes files, triggers workflows, sends prompts or accepts tasks.
Use the dedicated migration checks for SQL migration 002.

## Review existing deliveries

Reviewers give an explicit decision on the first line and evidence below. Legacy JSON votes are supported. A malformed vote leaves only that reviewer pending, without an automatic retry. The batch reports the role and reason. Select the delivery and preview pending reviews before spending another call. Findings longer than 550 characters may be excerpted for revision prompts.

Open Projects → Rooms & deliveries → Runs & deliveries → Team review → Preview reviews. Assignments include existing deliveries awaiting review once their prerequisites are complete. The owner reviews business requirements directly.

- A shared API contract goes to backend and frontend. Schema work goes to architecture and backend. Each reviewer gets one Sonnet request with current files, acceptance criteria and prerequisite context. They use distinct role prompts on the same model.
- Ordinary frontend and backend deliveries need only the code reviewer while an open QA task later in the plan depends on them. Ordinary QA and code review reports go directly to the owner. Every other delivery keeps its full review. Wording about security, access, payments, private data, databases or releases in the task or project brief also keeps it, as does tracked CI.
- **Also request a QA review** (or a code review) adds the skipped reviewer to one delivery. It sends nothing until the preview is approved. The choice cannot be cancelled while that reviewer's vote on the current version stands.
- The cap defaults to two calls. Approve the preview to start. Votes survive restart. Room participants and findings update as reviews run.
- Enable revision to reserve a conditional call after the reviewers. It runs only for requested changes within the preview. Each revision creates a separate folder and requires fresh reviews. At most two revisions are generated. Previous versions remain on disk.
- Select one delivery under Review scope to isolate a correction. Once both reviewers have voted and changes are requested, enabling revision with a cap of three can include the author and both new reviews in one preview. Sign-off lives in the office. An API contract revision may add docs/openapi.yaml while retaining all existing files.
- Preview remaining work after reaching the cap. The complete delivery must fit the request. Long prerequisite excerpts are marked partial. Board status is provided separately from old draft labels.
- Acceptance requires recorded approvals on this revision, completed prerequisites and unchanged files. Reviewers do not execute code or test migrations. The owner verifies real evidence before finishing.

## Starting a saved assignment

- After saving a plan, open the first ready task. For an existing plan use Projects → Rooms & deliveries, choose the project and task, then Start task. A manually claimed task is still eligible. The board status alone is not evidence of a reply.
- The assigned employee and a starter request are prepared automatically. An analyst begins with clarification questions or an SRS draft. Verify the provider, preview the exact text and approve one call. If a route is unavailable (including Google in rooms), choose an override explicitly. This leaves the saved model unchanged.
- Only a saved kickoff reply advances a new task to In progress. A durable marker prevents repeating the kickoff. Use Ask employee for follow-ups. Mark completion separately after checking the result. This is supervised, text-only work. No unattended deployment or background loop is started.
- Optimize plan previews local edits to eligible pending work. It can add an API contract, independent database, CI, integration, code review and documentation assignments. Only apply if those assumptions match your project. Original owners, IDs and board states are preserved. No model is called. Reopen the task after changing its dependencies.

## Try a task with your team

[Hands-on test checklist](docs/ROOM-TRIAL.md) · [Sample release requirements](docs/sample-release.md)

Use **Check sign-in** inside the task room for a status-only Claude CLI check. Search project files by path or text, then choose **Use matching passage** to replace the draft excerpt with nearby lines. Review the excerpt before attaching it. Image and PDF contents are not searched.

![Task room with a DevOps engineer and a designer in a disposable test project](docs/screens/rooms.jpg)

[Desktop meeting](docs/screens/roomswide.jpg) · [Phone meeting](docs/screens/roomsphone.jpg)

The meeting reuses Office floor characters and their local photos. Three seats are shown at a time. Use Previous and Next for larger groups. A diamond marks the lead and an arrow points to the question recipient. The scene is animated for illustration. Only the writing indicator signals a pending provider request.

For a live answer on Windows, use the signed-in native Claude Code executable described below. Check plan limits and disable extra usage first. Stop an existing office with Ctrl+C. From this checkout in CMD run

```bat
claude auth status
npm run start:claude
```

This looks for `%USERPROFILE%\.local\bin\claude.exe` or the trusted absolute path in `AI_COMPANY_CLAUDE_PATH`. Login is checked on a request. Pair at [the office](http://127.0.0.1:4317). For local-only work use `npm start` with provider flags off.

1. In **Team**, choose DevOps and open the task shortcut. In **Projects → Rooms & deliveries → More**, create a project with a short ID, brief and optional repository link. Assign “Plan an IIS staging release” to DevOps. For an existing CEO Office assignment, open **Task board → task details → Open task room**.
2. Choose **Ask employee**, select Sonnet if available and draft a question. Try “How can I check the deployment and roll back if the health check fails?” Preview the exact context, approve once and send. Read the reply in the room. Follow up there to retain context. The desk conversation is separate.
3. Invite a colleague, then hand off room leadership or request a review. Click a portrait to address a participant. The receiving employee can reopen the shared thread from their card. Use Refresh for changes from another view. Handoffs leave the board owner and status intact. Avatars react to room actions. No background employee, command execution or deployment starts from the room.
4. Edit project details or move an eligible project to Trash. Restore it to recover its rooms. The company project and projects with work in progress are protected.

### What persists and what leaves the office

- The room retains its initial assignment and 100 recent events on this computer. Each question is a fresh, tool-free request with bounded context, independent of provider session history. The preview includes the specialist, brief, task, up to two completed results from this project, an optional excerpt and up to eight recent events. Messages are included whole, newest first for selection and in chronological order for reading. The preview indicates excluded history and warns if the latest reply could not fit. For built-in company tasks with no board acceptance criteria, the matching task brief supplies the Acceptance section. Local notes are excluded. Pasted replies can be included. The rendered request is limited to 8,000 characters. Six provider attempts are shared across rooms per server run. A failed attempt can count.
- **Project files** imports snapshots from files or a folder into this browser profile and origin. A repository link opens the repository. It does not clone, sync or update files. Keep originals backed up. Clearing site data removes snapshots. Import up to 60 eligible files at once, 150 files and 20 MB per project. Text is limited to 512 KB per file, PNG, JPEG, WebP and PDF to 5 MB. Attach a selected excerpt or description including its path (2,000 characters total). Only the reviewed text is sent. Inspect it for secrets. Do not put confidential data in a shared Telegram bot.
- On first office start the current `office/board/tasks.json` seeds `office/memory/private/board.json`. Later starts and board commands use that private copy, so upstream seed changes are not merged into it. Before first startup the CLI uses the tracked board. Back up the ignored private folder securely with the server stopped. Room files and board data are local plaintext. Browser files need separate backups.


## Open the workspace

Use an interactive CMD window in the checkout.

```bat
npm ci --ignore-scripts --no-audit --no-fund
npm start
```

Open [the local office](http://127.0.0.1:4317) and enter the eight digits shown in the terminal. The code expires in five minutes, after five failed attempts or after one successful use. The session lives only in browser memory. After a refresh or lock, press Enter in that terminal for a new code. Office keeps running and other devices stay signed in. An existing `AI_COMPANY_TOKEN` disables pairing and requires that owner secret instead.

Stop the standalone API first because both use port 4317. The server accepts connections only from this machine. Edits affect the same JSON files as the CLI. Starting the office never invokes a model or deploys a project.

### New project

Choose **New project** to plan a project. Choose a short ID such as `iis-release`, describe the outcome or pick a sample brief. Local planning uses keyword rules. Optional Claude Sonnet planning sends the brief, language and available role IDs with your confirmation. Use synthetic examples until you have checked your provider settings.

- **Hybrid** suggests assignments you can change. **Automatic** locks the suggested assignments. **Manual** leaves the owners for you to select.
- **Economy** proposes Instinct. **Balanced** uses role-based defaults across providers. **Quality** proposes Opus. **Employee defaults** uses saved profiles. These are planning preferences, not measured cost or quality guarantees.
- Review questions, dependencies, owners, models and acceptance criteria. Revise the brief for a new preview if needed. Save only when ready. A changed board or team requires a new preview.
- Open a saved task to see the route and acceptance criteria. A plan does not change chat profiles, run tasks, send messages, deploy code or create tickets in GitHub or Azure DevOps.

Keep private data out of commits. See the private board and backup details above.

### Try a one-file task

1. Pick an unblocked coding task assigned to an active developer. Set its status to **In progress**, save, then reopen the task. For a disposable exercise use `node scripts/board.mjs add backend-developer "Return ready in status.js"` and select the new task in the company project.
2. Select a small UTF-8 file or enter `status.js` with source `export const status = 'pending'`. Keep personal data, tokens and company secrets out. Use at most 3,000 characters per version.
3. Try Manual with `export const status = 'ready'` as the proposed content. Alternatively choose a configured provider and approve a single draft request. This uses an explicit provider for this action. A task's routing preference does not grant access.
4. Inspect the changes. An optional second request asks the code reviewer for feedback. It requires separate consent and can use the same underlying model. Instinct forwards to a shared Telegram bot, so never use it for confidential code.
5. Approve the exact proposal and download a separate copy. Compare it locally and run your project tests before adopting it. Nothing is executed, merged, pushed or marked done automatically. Closing the form loses the draft.

Only the selected text, filename, task title, acceptance criteria, role and fixed request instructions are needed for generation. Review also sends the proposed text. The draft tool keeps no file archive. The board shows recent request outcomes for the current unlocked tab. The six-call allowance covers draft and review requests per server session, not chat, planning, tokens or provider billing. Restarting the server resets it.

### Employee overrides

Preview and save a team member in Team. Private overrides live in `office/memory/private/profiles.json` and apply to the local office and CLI. Suspended members cannot start new tasks. The company budget remains zero. External Claude and OpenCode copies still use the canonical Markdown profiles. These overrides do not change provider access.

### Employee conversations

Open the office and choose a desk to switch the conversation. Browse six desks at a time or switch to Cards for a directory. Search by name, role or model. Status comes from the board. The animations respect reduced-motion settings. Use the portrait control to pick a JPEG or PNG. Pick an illustrated preset or adjust the zoom and position of your own picture. The browser stores a cropped 256-pixel thumbnail on this device, separate from Git and the API. Anyone using the same browser profile can access its local storage. Remove the photo to return to the illustrated character. The local assistant answers from office data without calling a model. The office keeps the last 100 exchanges per employee in the ignored private folder on this computer. Enter a task ID to check an assignment. Use the profile editor to choose a route and an optional model ID. A saved preference does not provision a provider or change a subscription.

**Voice notes and manual replies**

Record up to 90 seconds. Listen, discard or save in the employee conversation. Only a reviewed text caption can request an answer. If the browser already supports local dictation for the selected language, you can enable it while recording. The office never uploads the recording. Audio and manually pasted exchanges are stored in IndexedDB on this browser profile and origin. They persist after locking, are accessible to others using that profile and are lost if site data is cleared.

For Antigravity, choose Manual, copy the question into your own signed-in session, review the answer and paste it back. This does not start an agent or run tools on your behalf.

**Optional Claude Code connection**

Use your own signed-in native [Claude Code CLI](https://code.claude.com/docs/en/cli-reference) version 2.1.248 or later on this computer. Check your plan and disable extra usage before enabling. The app cannot enforce an account spending cap. In CMD run `where claude.exe` and `claude auth status`. Use the actual trusted executable path below, not a shell script or link.

```bat
set "AI_COMPANY_CLAUDE_PATH=%USERPROFILE%\.local\bin\claude.exe"
set "AI_COMPANY_ENABLE_CLAUDE=1"
npm start
```

Select an active employee with an allowed `claude-standard` or `claude-opus` route. Leave the model blank for its default or choose `haiku`, `sonnet` or `opus` if available to you. Confirm each message. This sends the text and role ID to Claude for a single reply without prior chat history. The app checks for a Claude.ai login and runs in a temporary directory with tools disabled. It does not need an Anthropic API key. Authentication, quotas or unsupported flags can still cause a request to fail. Use Manual if unavailable. Stop the app and clear `AI_COMPANY_ENABLE_CLAUDE` to disable.

**Optional Instinct connection**

The desktop wrapper at `127.0.0.1:8000` forwards messages to a Telegram bot. Different employees may share that bot's context. Never send secrets or private project information. Review [the wrapper check](docs/INSTINCT.md) before enabling this. For the Instinct route use the default or `instinct`.

In CMD, stop the office with Ctrl+C and use the following in a trusted session.

```bat
set "AI_COMPANY_ENABLE_INSTINCT=1"
npm start
```

Choose Instinct in the employee conversation and confirm each message. To disable it, stop the office, run `set "AI_COMPANY_ENABLE_INSTINCT="` and restart. Provider messages can use your subscription. No live requests are made by tests.

### Review work

Open a task to add a note or meeting summary, or request a local review. State the action, target and proposed change. Review the exact details under Approvals. A decision records the owner's response only. It cannot deploy, send, spend, authorize a provider or change the task status. If the board changes or the review expires, refresh and request a new review.

Submitted activity stays in the local office's ignored private directory. Never include secrets. Drafts stay in the open tab and disappear when you lock or reload. Keep the same checkout for local history.

## Try the local API

From the checkout root in Windows CMD, run the following after pulling changes.

```bat
npm ci --ignore-scripts --no-audit --no-fund
node scripts/check-api.mjs
```

The check uses a temporary in-memory credential and previews a project without saving it. To start the local owner service, supply a new random secret through your process environment. This PowerShell example keeps the value out of files and console output.

```powershell
$env:AI_COMPANY_TOKEN = node -p "require('node:crypto').randomBytes(32).toString('hex')"
try {
  node apps/api/src/server.mjs
} finally {
  Remove-Item Env:AI_COMPANY_TOKEN -ErrorAction SilentlyContinue
}
```

The server listens on `http://127.0.0.1:4317` until Ctrl+C. Use an authorized client with the same runtime secret. See the [owner API](docs/API.md) for headers, revision checks and routes. Keep this service on loopback. The API and CLI share the same JSON files. Approval decisions remain unavailable here.

`npm run build` builds both workspaces. The [memory selector](docs/MEMORY.md) accepts reviewed summaries and a character budget. It does not collect chat history.

## Simulate a project

Run `node scripts/simulate.mjs` to follow a sample build status endpoint from Backend to QA to DevOps. A verifier checks the first two simulated results. Deployment waits for approval and never runs. The demo uses an in-memory database and a fake worker. It leaves the board unchanged and makes no provider calls.

## First five minutes

```powershell
node scripts/company.mjs name
node scripts/company.mjs team
node scripts/company.mjs next
node scripts/board.mjs preview demo api "Create a build status endpoint"
node scripts/company.mjs check
```

Preview is read-only. To keep the project, use the following commands once.

```powershell
node scripts/board.mjs new demo api "Create a build status endpoint"
node scripts/board.mjs list demo
node scripts/company.mjs next demo
```

Use api, web, mobile, devops or fullstack. Templates assign roles and dependencies by rule. They do not interpret the brief, run AI, contact a repository or start a worker.

## Customize

- Rename with `node scripts/company.mjs name "Studio Seven"`. The company ID and task history stay unchanged.
- Edit a profile in [office/agents](office/agents) or a numbered procedure in [office/skills](office/skills). Keep stable IDs and a unique skill. Edit the display name or persona inside the body.
- Run `node scripts/sync.mjs` to refresh local copies. Never edit generated copies by hand. Run `node scripts/sync.mjs --check` to detect drift.
- Run `node scripts/company.mjs doctor` for a file-presence check. It never signs in or verifies a provider.

## Start work

See the [roadmap](docs/ROADMAP.md) for the current order of work, the [master plan](docs/MASTER_PLAN.md), [execution queue](docs/IMPLEMENTATION_PLAN.md), [worker handoff](docs/HANDOFF.md), [board guide](office/board/README.md) and [safety boundaries](docs/SECURITY.md). Use `node scripts/company.mjs next` to see the current queue.

For Instinct setup, read [the Instinct guide](docs/INSTINCT.md) and run `node scripts/check-instinct.mjs`.

P01–P07 cover offline provider adapters and synthetic tests with injected workers. They do not make live AI calls.

## Try the SQLite handoff

P08–P10 add SQLite storage, task leases and an event log. The CLI still uses the JSON board.

```powershell
node scripts/check-storage.mjs
```

The demo imports and exports two sample tasks in memory. It rejects a duplicate claim and releases the QA task once DevOps finishes. It leaves the board unchanged and makes no provider calls. Node.js may print an experimental `node:sqlite` warning.

See the [storage contract](docs/DATABASE.md), [historical verification record](docs/VERIFICATION.md) and [GitHub Actions test workflow](https://github.com/muhammedeid/Ai-Company/actions/workflows/office-tests.yml).

Run `npm run check` and `npm test`, or use `node scripts/sync.mjs --check`, `node scripts/company.mjs check` and `node --test tests/office.test.mjs` if npm scripts are restricted.
