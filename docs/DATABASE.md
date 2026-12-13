# Storage contract

## Current JSON

office/board/tasks.json holds version, projects and tasks. Projects have a stable ID and brief. Tasks have an ID, project, owner, title, after list and status. Waiting adds a reason. Done adds evidence in result. Dependency IDs must be earlier in the same project. Keep profile Markdown separate from task data.

## Target SQLite store

| Table | Identity and constraints |
| --- | --- |
| companies | id, mutable display_name, policy_revision |
| employees | id, manager_id, route, profile_revision, active |
| projects | id, company_id, brief, isolation_policy, revision |
| tasks | id, project_id, owner_id, state, title, reason, result, revision, lease_until |
| dependencies | unique project_id + task_id + parent_id, same-project FKs, no self edges |
| runs | unique run_id, task_id, attempt, route, outcome, evidence, usage |
| grants | unique id, actor, project, destination, operation, digest, expiry, policy_revision, consumed_at |
| events | sequence, project_id, task_id, kind, UTC time, actor, sanitized detail |
| links | unique provider + destination + correlation, remote_ref, last_revision |
| memories | scope, scope_id, provenance, summary, visibility, retention |

Use foreign keys, transaction-level cycle checks and status constraints. Index tasks by project and state, dependencies by parent and events by project and sequence. Restrict write authority to the API and its CLI client.

## Cutover

Freeze writes, preserve a private read-only snapshot and validate it. Import into a fresh database within one transaction. Verify counts, IDs, edges and evidence by exporting a second snapshot. Switch both readers and writers together after owner approval. Retain JSON as an export. On failure before enabling writes, keep the old store. After new writes, reconcile events before any rollback.
