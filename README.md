# AI Company

Use Node.js 22.13 or later from this folder. The board and simulation work without installing packages. The API and web build require the locked npm dependencies. The editable display name lives in [company settings](office/company.json).

![Project board](docs/screens/dashboard.jpg)

[Mobile board](docs/screens/mobile.jpg) · [Tablet board](docs/screens/tablet.jpg)

Search by task ID, title or owner and filter by state. On phones, use the bottom navigation to move between the board, CEO Office, employees, approvals and settings. Theme and language persist on this browser. Pairing is still local to the computer running the office.

![Shared office on a desktop](docs/screens/office.jpg)

[Phone layout](docs/screens/phone.jpg) · Screenshots use a disposable test project.

## Open the workspace

Use an interactive CMD window in the checkout.

```bat
npm ci --ignore-scripts --no-audit --no-fund
npm start
```

Open [the local office](http://127.0.0.1:4317) and enter the eight digits shown in the terminal. The code expires in five minutes, after five failed attempts or after one successful use. The session lives only in browser memory. Restart with Ctrl+C and `npm start` to pair again after refresh or lock. An existing `AI_COMPANY_TOKEN` disables pairing and requires that owner secret instead.

Stop the standalone API first because both use port 4317. The server accepts connections only from this machine. Edits affect the same JSON files as the CLI. Starting the office never invokes a model or deploys a project.

### CEO Office

Open **CEO Office** to plan a project. Choose a short ID such as `iis-release`, describe the outcome or pick a sample brief. Local planning uses keyword rules. Optional Claude Sonnet planning sends the brief, language and available role IDs with your confirmation. Use synthetic examples until you have checked your provider settings.

- **Hybrid** suggests assignments you can change. **Automatic** locks the suggested assignments. **Manual** leaves the owners for you to select.
- **Economy** proposes Instinct. **Balanced** uses role-based defaults across providers. **Quality** proposes Opus. **Employee defaults** uses saved profiles. These are planning preferences, not measured cost or quality guarantees.
- Review questions, dependencies, owners, models and acceptance criteria. Revise the brief for a new preview if needed. Save only when ready. A changed board or team requires a new preview.
- Open a saved task to see the route and acceptance criteria. A plan does not change chat profiles, run tasks, send messages, deploy code or create tickets in GitHub or Azure DevOps.

The active board lives in a tracked file. Keep private project details out of commits.

### Try a one-file task

1. Pick an unblocked coding task assigned to an active developer. Set its status to **In progress**, save, then reopen the task. For a disposable exercise use `node scripts/board.mjs add backend-developer "Return ready in status.js"` and select the new task in the company project.
2. Select a small UTF-8 file or enter `status.js` with source `export const status = 'pending'`. Keep personal data, tokens and company secrets out. Use at most 3,000 characters per version.
3. Try Manual with `export const status = 'ready'` as the proposed content. Alternatively choose a configured provider and approve a single draft request. This uses an explicit provider for this action. A task's routing preference does not grant access.
4. Inspect the changes. An optional second request asks the code reviewer for feedback. It requires separate consent and can use the same underlying model. Instinct forwards to a shared Telegram bot, so never use it for confidential code.
5. Approve the exact proposal and download a separate copy. Compare it locally and run your project tests before adopting it. Nothing is executed, merged, pushed or marked done automatically. Closing the form loses the draft.

Only the selected text, filename, task title, acceptance criteria, role and fixed request instructions are needed for generation. Review also sends the proposed text. The office keeps no file archive. The board shows recent request outcomes for the current unlocked tab. The six-call allowance covers draft and review requests per server session, not chat, planning, tokens or provider billing. Restarting the server resets it.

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

See the [master plan](docs/MASTER_PLAN.md), [execution queue](docs/IMPLEMENTATION_PLAN.md), [worker handoff](docs/HANDOFF.md), [board guide](office/board/README.md) and [safety boundaries](docs/SECURITY.md). Use `node scripts/company.mjs next` to see the current queue.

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
