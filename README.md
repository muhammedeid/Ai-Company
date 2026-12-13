# Local software office

Use Node.js 22.13 or later from this folder. The starter has no package installation, account or network requirement. The current display name lives in [company settings](office/company.json).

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

See the [master plan](docs/MASTER_PLAN.md), [execution queue](docs/IMPLEMENTATION_PLAN.md), [worker handoff](docs/HANDOFF.md) and [board guide](office/board/README.md). Review [safety boundaries](docs/SECURITY.md) before using any external tool.

Run `npm run check` and `npm test`, or use `node scripts/sync.mjs --check`, `node scripts/company.mjs check` and `node --test tests/office.test.mjs` if npm scripts are restricted.
