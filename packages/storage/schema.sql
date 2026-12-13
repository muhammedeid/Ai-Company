-- SQLite schema for the company task store. Apply through migrate() in one transaction.
CREATE TABLE IF NOT EXISTS companies (
  id TEXT PRIMARY KEY NOT NULL,
  display_name TEXT NOT NULL,
  policy_revision INTEGER NOT NULL DEFAULT 1 CHECK (policy_revision > 0)
);
CREATE TABLE IF NOT EXISTS employees (
  id TEXT PRIMARY KEY NOT NULL,
  manager_id TEXT REFERENCES employees(id) ON UPDATE CASCADE ON DELETE SET NULL,
  route TEXT NOT NULL,
  profile_revision INTEGER NOT NULL DEFAULT 1 CHECK (profile_revision > 0),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
);
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY NOT NULL,
  company_id TEXT NOT NULL REFERENCES companies(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  brief TEXT NOT NULL,
  template TEXT NOT NULL DEFAULT '',
  isolation_policy TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  position INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON UPDATE CASCADE ON DELETE CASCADE,
  owner_id TEXT NOT NULL REFERENCES employees(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  state TEXT NOT NULL CHECK (state IN ('todo', 'doing', 'waiting', 'done')),
  title TEXT NOT NULL,
  reason TEXT,
  result TEXT,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  lease_owner TEXT,
  lease_until INTEGER CHECK (lease_until IS NULL OR (typeof(lease_until) = 'integer' AND lease_until >= 0)),
  position INTEGER NOT NULL DEFAULT 0,
  UNIQUE (project_id, id),
  CHECK ((state = 'waiting' AND reason IS NOT NULL AND length(trim(reason)) > 0) OR (state <> 'waiting' AND reason IS NULL)),
  CHECK ((state = 'done' AND result IS NOT NULL AND length(trim(result)) > 0) OR (state <> 'done' AND result IS NULL)),
  CHECK ((lease_owner IS NULL) = (lease_until IS NULL)),
  CHECK (lease_owner IS NULL OR state = 'doing')
);
CREATE TABLE IF NOT EXISTS dependencies (
  project_id TEXT NOT NULL REFERENCES projects(id) ON UPDATE CASCADE ON DELETE CASCADE,
  task_id TEXT NOT NULL,
  parent_id TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (project_id, task_id, parent_id),
  CHECK (task_id <> parent_id),
  FOREIGN KEY (project_id, task_id) REFERENCES tasks(project_id, id) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (project_id, parent_id) REFERENCES tasks(project_id, id) ON UPDATE CASCADE ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS runs (
  run_id TEXT PRIMARY KEY NOT NULL,
  task_id TEXT NOT NULL REFERENCES tasks(id) ON UPDATE CASCADE ON DELETE CASCADE,
  attempt INTEGER NOT NULL CHECK (attempt > 0),
  route TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('succeeded', 'waiting', 'failed', 'cancelled')),
  evidence TEXT,
  usage TEXT NOT NULL DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS grants (
  id TEXT PRIMARY KEY NOT NULL,
  actor TEXT NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON UPDATE CASCADE ON DELETE CASCADE,
  destination TEXT NOT NULL,
  operation TEXT NOT NULL,
  digest TEXT NOT NULL,
  expiry TEXT NOT NULL,
  policy_revision INTEGER NOT NULL CHECK (policy_revision > 0),
  consumed_at TEXT
);
CREATE TABLE IF NOT EXISTS events (
  sequence INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id TEXT NOT NULL REFERENCES projects(id) ON UPDATE CASCADE ON DELETE CASCADE,
  task_id TEXT,
  kind TEXT NOT NULL,
  occurred_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  actor TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '{}',
  CHECK (occurred_at GLOB '????-??-??T??:??:??.???Z'),
  FOREIGN KEY (project_id, task_id) REFERENCES tasks(project_id, id) ON UPDATE CASCADE ON DELETE RESTRICT
);
CREATE TABLE IF NOT EXISTS links (
  provider TEXT NOT NULL,
  destination TEXT NOT NULL,
  correlation TEXT NOT NULL,
  remote_ref TEXT NOT NULL,
  last_revision INTEGER NOT NULL DEFAULT 0 CHECK (last_revision >= 0),
  PRIMARY KEY (provider, destination, correlation)
);
CREATE TABLE IF NOT EXISTS memories (
  scope TEXT NOT NULL,
  scope_id TEXT NOT NULL,
  provenance TEXT NOT NULL,
  summary TEXT NOT NULL,
  visibility TEXT NOT NULL CHECK (visibility IN ('private', 'project', 'company')),
  retention TEXT NOT NULL,
  PRIMARY KEY (scope, scope_id, provenance)
);

CREATE INDEX IF NOT EXISTS idx_tasks_project_state_order ON tasks(project_id, state, position, id);
CREATE INDEX IF NOT EXISTS idx_dependencies_parent ON dependencies(project_id, parent_id, task_id);
CREATE INDEX IF NOT EXISTS idx_events_project_sequence ON events(project_id, sequence);
CREATE INDEX IF NOT EXISTS idx_runs_task_attempt ON runs(task_id, attempt);
CREATE INDEX IF NOT EXISTS idx_grants_project_expiry ON grants(project_id, expiry);

CREATE TRIGGER IF NOT EXISTS dependencies_no_cycle_insert
BEFORE INSERT ON dependencies
BEGIN
  SELECT RAISE(ABORT, 'dependency cycle')
  WHERE EXISTS (
    WITH RECURSIVE ancestors(id) AS (
      SELECT NEW.parent_id
      UNION
      SELECT d.parent_id FROM dependencies d JOIN ancestors a ON d.task_id = a.id
      WHERE d.project_id = NEW.project_id
    )
    SELECT 1 FROM ancestors WHERE id = NEW.task_id
  );
END;
CREATE TRIGGER IF NOT EXISTS dependencies_no_cycle_update
BEFORE UPDATE OF project_id, task_id, parent_id ON dependencies
BEGIN
  SELECT RAISE(ABORT, 'dependency cycle')
  WHERE EXISTS (
    WITH RECURSIVE ancestors(id) AS (
      SELECT NEW.parent_id
      UNION
      SELECT d.parent_id FROM dependencies d JOIN ancestors a ON d.task_id = a.id
      WHERE d.project_id = NEW.project_id
        AND NOT (d.project_id = OLD.project_id AND d.task_id = OLD.task_id AND d.parent_id = OLD.parent_id)
    )
    SELECT 1 FROM ancestors WHERE id = NEW.task_id
  );
END;

PRAGMA user_version = 1;
