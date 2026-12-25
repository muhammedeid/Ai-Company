import test from 'node:test'
import assert from 'node:assert/strict'
import { reviewers, allReviewers } from '../apps/api/src/reviews.mjs'

const task = (id, owner, after = [], extra = {}) => ({ id, owner, after, title:'Build results page', acceptance:'Show passed and failed rows', status:'waiting', ...extra })
const both = ['code-reviewer','qa-engineer']
const rule = (tasks, id, brief = 'Page listing build results', entry) => reviewers(tasks.find(t => t.id === id), { tasks, brief }, entry)
const plan = (extra = {}) => [
  task('T1','business-analyst'), task('T2','frontend-developer',['T1'],extra),
  task('T3','qa-engineer',['T2'],{ status:'todo' }), task('T4','code-reviewer',['T3'],{ status:'todo' })
]

test('ordinary code needs one review when a test task follows', () => {
  assert.deepEqual(rule(plan(),'T2'), ['code-reviewer'])
  const deeper = [task('T1','backend-developer'), task('T2','frontend-developer',['T1']), task('T3','qa-engineer',['T2'],{ status:'todo' })]
  assert.deepEqual(rule(deeper,'T1'), ['code-reviewer'])
})

test('code keeps both reviews when no open test task depends on it', () => {
  assert.deepEqual(rule(plan().slice(0,2),'T2'), both)
  const unrelated = plan(); unrelated[2].after = ['T1']
  assert.deepEqual(rule(unrelated,'T2'), both)
  const finished = plan(); finished[2].status = 'done'
  assert.deepEqual(rule(finished,'T2'), both)
})

test('test and review reports go straight to the owner', () => {
  assert.deepEqual(rule(plan(),'T3'), [])
  assert.deepEqual(rule(plan(),'T4'), [])
})

test('risky wording in the task or the project keeps every review', () => {
  for (const title of ['Add login authentication','Payments screen','صلاحيات المستخدمين','تجهيز نشر الإصدار','Private customer data export']) {
    assert.deepEqual(rule(plan({ title }),'T2'), both, title)
  }
  for (const id of ['T2','T3','T4']) {
    const tasks = plan()
    assert.deepEqual(rule(tasks,id,'Rotate credentials for the release'), allReviewers(tasks.find(t => t.id === id)))
  }
})

test('a phone app is read for security as soon as people sign in', () => {
  const app = title => [task('T1','mobile-developer',[],{ title }), task('T2','qa-engineer',['T1'],{ status:'todo' })]
  assert.deepEqual(rule(app('Lunch app for phones'),'T1'), ['code-reviewer'])
  assert.deepEqual(rule(app('Ticket app with sign-in and permissions'),'T1'), ['code-reviewer','security-engineer'])
})

test('other roles, tracked CI, an added review and unknown context are unchanged', () => {
  for (const owner of ['database-engineer','devops-engineer','software-architect','security-engineer','ui-ux-designer']) {
    const tasks = [task('T1',owner), task('T2','qa-engineer',['T1'],{ status:'todo' })]
    assert.deepEqual(rule(tasks,'T1'), allReviewers(tasks[0]), owner)
  }
  assert.deepEqual(rule(plan({ ci:{} }),'T2'), both)
  assert.deepEqual(rule(plan(),'T2',undefined,{ extraReview:true }), both)
  assert.deepEqual(reviewers(plan()[1]), both)
})
