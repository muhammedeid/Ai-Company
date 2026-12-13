# Architecture and contracts

## Running today

Node reads office/company.json, office/routing.json and the canonical Markdown profiles. The board script is the only JSON writer for tasks. It validates the state under a local lock. Project previews work in memory. The brief command joins a single card with its skill, brief and immediate results. It never launches a provider.

## Target boundary

The React web client, mobile PWA and Electron shell share one authenticated Fastify API. The API owns authorization, state and event cursors. The orchestrator leases eligible tasks from one repository. The router proposes an allowed adapter. A policy gate validates the data destination and any one-use approval before dispatch. A separate restricted worker receives one checkout and a bounded request. The coordinator alone records verified outcomes.

## Worker v1

| Field | Contract |
| --- | --- |
| runId, projectId, taskId, workspaceId | Required opaque IDs with no file paths |
| roleId, route, model | Resolved against an approved registry |
| goal, inputs | One short goal and a list of allowlisted relative files |
| grants, timeoutMs, outputLimit | Explicit capabilities, deadline and byte ceiling |
| outcome | succeeded, waiting, failed or cancelled |
| evidence | Changed relative paths, check commands and results |
| usage | Reported input/output tokens, time, optional cost or unknown |

A worker success is evidence awaiting verification. Only the coordinator may move a task to done. On lost lease or uncertain remote result, reconcile by run ID and correlation before retrying. Never repeat an irreversible action automatically.

## Connectors

Select Azure DevOps Server, GitHub or both per project. Define one issue tracker as authoritative and keep explicit links to PRs in the selected repository. Record an approved endpoint, server version, project and repository per mapping. Normalize branch and work-item IDs. Build offline previews before introducing separately approved writes.
