import { company } from '../../scripts/common.mjs';
import { team } from '../../scripts/team.mjs';
import { validate } from '../../scripts/workflow.mjs';

const extra = p => Object.fromEntries(['name','repo','archived','decisions'].filter(k=>Object.hasOwn(p,k)).map(k=>[k,p[k]]))
function assertShape(snapshot) {
  const checkKeys = (value, allowed, label) => {
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
        Object.keys(value).some(key => !allowed.includes(key))) {
      throw new Error('Unexpected ' + label + ' fields');
    }
  };
  checkKeys(snapshot, ['version', 'projects', 'tasks'], 'board');
  for (const project of snapshot.projects) {
    checkKeys(project, ['id', 'template', 'brief','name','repo','archived','decisions'], 'project');
    if (Object.hasOwn(project, 'template') &&
        (typeof project.template !== 'string' || !project.template.trim())) {
      throw new Error('Project template must be a nonempty string when present');
    }
  }
  for (const task of snapshot.tasks) {
    checkKeys(task, ['id', 'project', 'owner', 'title', 'after', 'status', 'reason', 'result', 'route', 'modelId', 'acceptance', 'rationale'], 'task');
    if (task.status !== 'waiting' && Object.hasOwn(task, 'reason')) throw new Error('Reason is only valid for waiting tasks');
    if (task.status !== 'done' && Object.hasOwn(task, 'result')) throw new Error('Result is only valid for done tasks');
  }
}
const snapshotShape = value => ({
  version: value.version,
  projects: value.projects.map(p => ({ id: p.id, ...(p.template === undefined ? {} : { template: p.template }), brief: p.brief, ...extra(p) })),
  tasks: value.tasks.map(t => ({
    id: t.id, project: t.project, owner: t.owner, title: t.title, after: [...t.after], status: t.status,
    ...(t.route === undefined ? {} : { route:t.route, modelId:t.modelId, acceptance:t.acceptance, rationale:t.rationale }),
    ...(t.reason === undefined ? {} : { reason: t.reason }),
    ...(t.result === undefined ? {} : { result: t.result })
  }))
});
const equal = (a,b) => JSON.stringify(snapshotShape(a)) === JSON.stringify(snapshotShape(b));

export function importBoard(db, snapshot) {
  assertShape(snapshot);
  validate(snapshot);
  const wanted = snapshotShape(snapshot);
  db.exec('BEGIN IMMEDIATE');
  try {
    const occupied = ['companies','employees','projects','tasks','dependencies','runs','grants','events','links','memories']
      .some(table => db.prepare('SELECT EXISTS(SELECT 1 FROM ' + table + ') AS present').get().present);
    if (occupied) {
      const current = exportBoard(db);
      if (!equal(current, wanted)) throw new Error('Storage is not fresh or snapshot conflicts with imported data');
      db.exec('COMMIT');
      return current;
    }
    const config = company();
    const staff = team();
    db.prepare('INSERT INTO companies (id, display_name) VALUES (?, ?)').run(config.id, config.name);
    const addEmployee = db.prepare('INSERT INTO employees (id, manager_id, route, active) VALUES (?, NULL, ?, 1)');
    for (const person of staff.values()) addEmployee.run(person.id, person.route);
    const setManager = db.prepare('UPDATE employees SET manager_id = ? WHERE id = ?');
    for (const person of staff.values()) setManager.run(person.manager === 'owner' ? null : person.manager, person.id);

    const addProject = db.prepare('INSERT INTO projects (id, company_id, brief, template, isolation_policy, position) VALUES (?, ?, ?, ?, ?, ?)');
    snapshot.projects.forEach((p, position) => addProject.run(p.id, config.id, p.brief, p.template ?? '', 'project', position));
    const metadata=snapshot.projects.filter(p=>Object.keys(extra(p)).length)
    if(metadata.length){
      db.exec('CREATE TABLE IF NOT EXISTS workspace_info (id TEXT PRIMARY KEY REFERENCES projects(id), details TEXT NOT NULL) STRICT')
      const insert=db.prepare('INSERT INTO workspace_info VALUES (?,?)')
      for(const p of metadata)insert.run(p.id,JSON.stringify(extra(p)))
    }
    const addTask = db.prepare('INSERT INTO tasks (id, project_id, owner_id, state, title, reason, result, position) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    snapshot.tasks.forEach((t, position) => addTask.run(t.id, t.project, t.owner, t.status, t.title, t.reason ?? null, t.result ?? null, position));
    const planned = snapshot.tasks.filter(t => t.route);
    if (planned.length) {
      db.exec('CREATE TABLE IF NOT EXISTS task_plans (task_id TEXT PRIMARY KEY REFERENCES tasks(id) ON DELETE CASCADE, route TEXT NOT NULL, model TEXT NOT NULL, acceptance TEXT NOT NULL, rationale TEXT NOT NULL) STRICT');
      const insert = db.prepare('INSERT INTO task_plans VALUES (?, ?, ?, ?, ?)');
      for (const t of planned) insert.run(t.id,t.route,t.modelId,t.acceptance,t.rationale);
    }
    const addEdge = db.prepare('INSERT INTO dependencies (project_id, task_id, parent_id, position) VALUES (?, ?, ?, ?)');
    for (const task of snapshot.tasks) task.after.forEach((parent, position) => addEdge.run(task.project, task.id, parent, position));

    const result = exportBoard(db);
    if (!equal(result, wanted)) throw new Error('Imported snapshot does not round-trip without data loss');
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch {}
    throw error;
  }
}

export function exportBoard(db) {
  const projects = db.prepare('SELECT id, template, brief FROM projects ORDER BY position, id').all()
    .map(p => ({ id: p.id, ...(p.template ? { template: p.template } : {}), brief: p.brief }));
  if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='workspace_info'").get()){
    const info=db.prepare('SELECT details FROM workspace_info WHERE id=?')
    for(const project of projects)Object.assign(project,extra(JSON.parse(info.get(project.id)?.details??'{}')))
  }
  const taskRows = db.prepare('SELECT id, project_id AS project, owner_id AS owner, title, state AS status, reason, result FROM tasks ORDER BY position, id').all();
  const edgeMap = new Map();
  for (const edge of db.prepare('SELECT task_id, parent_id FROM dependencies ORDER BY task_id, position, parent_id').all()) {
    const parents = edgeMap.get(edge.task_id) ?? [];
    parents.push(edge.parent_id);
    edgeMap.set(edge.task_id, parents);
  }
  const plans = new Map();
  if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='task_plans'").get()) {
    for (const { task_id, ...plan } of db.prepare('SELECT task_id, route, model AS modelId, acceptance, rationale FROM task_plans').all()) {
      plans.set(task_id,plan);
    }
  }
  const tasks = taskRows.map(t => ({
    id: t.id, project: t.project, owner: t.owner, title: t.title,
    after: edgeMap.get(t.id) ?? [], status: t.status,
    ...plans.get(t.id),
    ...(t.reason === null ? {} : { reason: t.reason }),
    ...(t.result === null ? {} : { result: t.result })
  }));
  return { version: 1, projects, tasks };
}
