import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, cpSync, readFileSync, writeFileSync, existsSync, realpathSync, rmSync } from 'node:fs'
import { join, dirname, basename } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { root } from '../scripts/common.mjs'
import { team } from '../scripts/team.mjs'
import { cards, validate, board } from '../scripts/workflow.mjs'

function fixture(t) {
  const scratch = realpathSync(tmpdir())
  const folder = mkdtempSync(join(scratch,'ai-office-test-'))
  t.after(() => {
    const target = realpathSync(folder)
    assert.equal(dirname(target),scratch)
    assert.match(basename(target),/^ai-office-test-[a-z0-9]{6}$/i)
    rmSync(target, { recursive:true, maxRetries:2 })
  })
  for (const item of ['scripts','office/agents','office/skills','office/company.json','office/routing.json','office/templates','docs/tasks'])
    cpSync(join(root,item),join(folder,item),{recursive:true})
  const run = (script,...args) => {
    const result = spawnSync(process.execPath,[join(folder,'scripts',script + '.mjs'),...args],{encoding:'utf8',timeout:12000})
    assert.ifError(result.error)
    return result
  }
  function ok(script,...args) {
    const { status, stdout, stderr } = run(script,...args)
    assert.equal(status,0,stderr)
    return stdout.trim()
  }
  const file = join(folder,'office/board/tasks.json')
  const snapshot = () => readFileSync(file,'utf8')
  const no = (script,...args) => {
    const original = snapshot()
    const { status, stderr } = run(script,...args)
    assert.equal(status,1,args.join(' '))
    assert.equal(snapshot(),original)
    return stderr
  }
  assert.match(ok('board','seed'),/32 planning/)
  return {folder, file, ok, no, snapshot}
}

test('team, reporting lines and all plan dependencies are valid',()=>{
  assert.equal(team().size,14)
  assert.equal(cards().length,32)
  validate(board())
  for (const c of cards()) assert.ok(team().has(c.owner))
})
test('seed is idempotent and a rename changes no IDs',t=>{
  const { ok,no,snapshot } = fixture(t)
  const before=snapshot()
  assert.match(ok('board','seed'),/^0 /)
  assert.equal(ok('company','name','Studio 7'),'Studio 7')
  assert.match(ok('company','next'),/^Studio 7 .*P01/)
  no('company','name','  ')
  assert.equal(ok('company','name'),'Studio 7')
  assert.equal(snapshot(),before)
})
test('dependency release requires an actual one-line result',t=>{
  const {ok,no} = fixture(t)
  no('board','set','P03','doing')
  no('company','brief','P03')
  no('board','done','P01','Early')
  ok('board','set','P01','doing')
  no('board','set','P01','doing')
  no('board','done','P01','two\nlines')
  no('board','done','P01','')
  ok('board','done','P01','Verified synthetic fixture')
  assert.match(ok('company','brief','P03'),/Verified synthetic fixture/)
  ok('board','set','P03','doing')
  no('board','set','P01','todo')
})
test('preview is read-only and every template creates a separate dependency chain',t=>{
  const {ok,no,snapshot} = fixture(t)
  for (const type of ['api','web','mobile','fullstack','devops']) {
    const args = ['demo-'+type,type,'Example project']
    const before = snapshot()
    const preview = ok('board','preview',...args)
    assert.equal(snapshot(),before)
    assert.equal(ok('board','new',...args),preview)
    assert.match(ok('company','next',args[0]),/business-analyst/)
    no('board','new',...args)
  }
  no('board','new','../oops','api','bad')
  no('board','new','bad','unknown','bad')
  no('board','add','backend-developer','Invalid','demo-web','T001')
})
test('assignment, waiting reasons, recovery and parallel limits',t=>{
  const {ok,no} = fixture(t)
  assert.match(ok('board','add','qa-engineer','Inspect a sample'),/^T001/)
  no('board','add','absent','bad')
  no('board','add','qa-engineer','bad','company','P01,P01')
  no('board','add','qa-engineer','bad','company','P98')
  no('board','set','T001','waiting','  ')
  ok('board','set','P01','doing')
  ok('board','set','P02','doing')
  assert.match(no('board','set','T001','doing'),/Concurrency/)
  ok('board','set','P01','waiting','Missing input')
  assert.match(ok('board','list'),/Missing input/)
  ok('board','set','T001','doing')
  ok('board','set','T001','todo')
  ok('board','set','P01','doing')
  assert.doesNotMatch(ok('board','list'),/Missing input/)
})
test('a writer lock or corrupt JSON cannot wipe live tasks',t=>{
  const {no,file} = fixture(t)
  writeFileSync(file+'.lock','synthetic lock')
  assert.match(no('board','set','P01','doing'),/writer/)
  assert.ok(existsSync(file+'.lock'))
})
test('a malformed board is never reset by seeding',t=>{
  const {file,no} = fixture(t)
  writeFileSync(file,'{broken')
  no('board','seed')
})
test('agent copies regenerate after source edits and detect drift',t=>{
  const {folder,ok,no}=fixture(t)
  ok('sync')
  ok('sync','--check')
  const copy=join(folder,'.claude/agents/cto.md')
  const original=join(folder,'office/agents/cto.md')
  writeFileSync(original, readFileSync(original,'utf8').replace('Nour','Sample'))
  no('sync','--check')
  ok('sync')
  const normalized = file => readFileSync(file,'utf8').replaceAll('\r\n','\n')
  assert.equal(normalized(original),normalized(copy))
  assert.match(readFileSync(join(folder,'.opencode/agents/cto.md'),'utf8'),/Sample/)
  no('company','brief','../../anything')
})
