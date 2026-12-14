import assert from 'node:assert/strict';
import { openStore } from '../packages/storage/open.mjs';
import { importBoard } from '../packages/storage/import.mjs';
import { createTaskStore } from '../packages/task-manager/store.mjs';
import { tick } from '../packages/orchestrator/tick.mjs';

const projectId = 'build-status';
const tasks = [
  { id: 'T001', owner: 'backend-developer', title: 'Add build status endpoint', after: [] },
  { id: 'T002', owner: 'qa-engineer', title: 'Check build status response', after: ['T001'] },
  { id: 'T003', owner: 'devops-engineer', title: 'Deploy build status endpoint', after: ['T002'] }
].map(task => ({ ...task, project: projectId, status: 'todo' }));

const routing = {
  fixture: { id: 'route-backend-change-001', category: 'backend_change', risk: 'medium' },
  deterministic: true, approved: true, destinationAllowed: true, checkoutAllowed: true,
  toolsAllowed: true, activeTasks: 0, retries: 0
};
const deploy = { operation: 'deploy', destination: 'demo', ceiling: 0, cost: 0 };

const db = openStore();
try {
  importBoard(db, { version: 1, projects: [{ id: projectId, brief: 'Show build status' }], tasks });
  const store = createTaskStore(db);
  console.log('Build status | Simulation only | No provider calls or live project data');
  for (const task of tasks) {
    assert.deepEqual(store.ready(projectId).map(row => row.id), [task.id]);
    const approval = task.id === 'T003' ? deploy : null;
    const { status, runId, reason } = tick(db, {
      projectId, taskId: task.id, routing, approval,
      verify: (result, request) => request.roleId === task.owner && request.goal === task.title &&
        result.summary === 'Fake runner completed task ' + task.id + '.' &&
        result.evidence.changedPaths.length === 0
    });
    const label = [task.id, task.owner, task.title, status].join(' | ');
    if (approval) {
      assert.equal(status, 'waiting');
      assert.equal(reason, 'approval_required');
      assert.equal(db.prepare('SELECT count(*) AS n FROM runs WHERE task_id = ?').get(task.id).n, 0);
      console.log(label + ' | Deployment approval required. No deployment run.');
    } else {
      assert.equal(status, 'done');
      const review = db.prepare(`
        SELECT e.detail FROM runs r JOIN events e ON e.task_id = r.task_id
        WHERE r.task_id = ? AND r.run_id = ? AND r.outcome = 'succeeded'
          AND e.kind = 'verified' AND e.actor = 'verifier'
      `).get(task.id, runId);
      assert.equal(JSON.parse(review.detail).runId, runId);
      console.log(label + ' | Verifier confirmed the simulated result. No files changed.');
    }
  }
} finally {
  db.close();
}
