import test from 'node:test'
import assert from 'node:assert/strict'
import {migrationPaths} from '../apps/api/src/sql-evidence.mjs'
import {read} from '../scripts/common.mjs'
import {conflicts,repair,verifier} from '../scripts/sql-repair.mjs'

test('baseline owns tables even when 002 conditionally creates them',()=>{
  const [up,down,checks]=migrationPaths
  const files={
    'db/001.sql':'CREATE TABLE dbo.Notification (State nvarchar(20),RuleId int NOT NULL);',
    [up]:"IF OBJECT_ID('dbo.Notification') IS NULL CREATE TABLE dbo.Notification (BuildId int REFERENCES dbo.Build(Id));",
    [down]:'DROP TABLE IF EXISTS [dbo].[Notification];',
    [checks]:"INSERT dbo.Notification(BuildId) VALUES(1); UPDATE dbo.Notification SET Status='Bogus';"
  }
  assert.equal(conflicts(files).length,5)
  assert.throws(()=>repair(files),/No automatic repair/)
  assert.deepEqual(conflicts({...files,[up]:'ALTER TABLE dbo.Notification ADD Attempts int;',[down]:'',[checks]:''}),[])
})

test('compiled gate checks reversal against original schema',()=>{
  const result=verifier(read('scripts/sql-gate/verify.ps1'))
  assert.match(result,/Unexpected retry objects/)
  assert.match(result,/\$reversal DELETE FROM dbo.GateMarker/)
  assert.throws(()=>verifier(''),/template/)
})
