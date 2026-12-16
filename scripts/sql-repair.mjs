import {digest,migrationPaths} from '../apps/api/src/sql-evidence.mjs'

const [up,down,test,notes]=migrationPaths
const baseline='db/001.sql'
const known={
  [baseline]:'3b27b8ce12f067f165311ef01e2e863ab64f73858bd4b9dd27faa920ea11ec37',
  [up]:'3c5aa87e566a3be6a000989d0df7abe8a938de04d7aa6c614d4fc91410388909',
  [down]:'4ba08ba18297e5667ef5aad8c3b93b2aced109cde1cfc258890da2a42e4ee785',
  [test]:'e49e753572decfc9a1cb0ac4ce8868cb109ba238f2a92fde6783e0d69c7f26d5',
  [notes]:'b9ccecae0b26bc1e789030cb7e050ef5e8405d4ae451db72b100952ae1286e8c'
}
const hash=text=>digest((text??'').replaceAll('\r\n','\n'))

// Preflight for this SQL Server migration family. Never substitutes for execution.
export function conflicts(files){
  const sql=key=>(files[key]??'').replace(/--[^\n]*|\/\*[\s\S]*?\*\/|[\[\]]/g,'').toLowerCase()
  const base=sql(baseline),forward=sql(up),reverse=sql(down),checks=sql(test)
  const issues=[]
  const tables=new Set(Array.from(base.matchAll(/create\s+table\s+(?:dbo\.)?(\w+)/g),m=>m[1]))
  for(const m of forward.matchAll(/create\s+table\s+(?:dbo\.)?(\w+)/g))
    if(tables.has(m[1]))issues.push('002 recreates baseline table dbo.'+m[1])
  for(const m of reverse.matchAll(/drop\s+table\s+(?:if\s+exists\s+)?(?:dbo\.)?(\w+)/g))
    if(tables.has(m[1]))issues.push('Rollback drops baseline table dbo.'+m[1])
  for(const m of forward.matchAll(/references\s+(?:dbo\.)?(\w+)/g))
    if(!tables.has(m[1])&&!new RegExp('create\\s+table\\s+(?:dbo\\.)?'+m[1]+'\\b').test(forward))
      issues.push('Missing FK target dbo.'+m[1])
  const notification=base.match(/create\s+table\s+(?:dbo\.)?notification\s*\(([^;]+)/)?.[1]??''
  if(/\bstate\b/.test(notification)&&/notification\s*(?:\(\s*|set\s+)status\b/.test(forward+'\n'+checks))
    issues.push('Notification uses State instead of Status')
  if(/ruleid\s+int\s+not\s+null/.test(notification)&&
     [...checks.matchAll(/insert\s+(?:into\s+)?(?:dbo\.)?notification\s*\(([^)]+)/g)].some(m=>!/\bruleid\b/.test(m[1])))
    issues.push('Notification insert missing RuleId')
  if(forward.includes('ck_notif_state')&&hash(files[baseline])!==known[baseline])
    issues.push('Unverified baseline for additive notification migration')
  return [...new Set(issues)]
}

function negative(label,statement,errors){
  return `BEGIN TRY
 ${statement};
 THROW 51020,'Unexpected success: ${label}',1;
END TRY
BEGIN CATCH
 IF ERROR_NUMBER() NOT IN (${errors}) OR XACT_STATE()<>1 THROW;
 PRINT 'PASS ${label} rejected';
END CATCH;
`
}

export function repair(files){
  for(const [key,value] of Object.entries(known))
    if(hash(files[key])!==value)throw Error('No automatic repair for this revision of '+key)
  return {
    [up]:`SET XACT_ABORT ON;
BEGIN TRAN;
IF COL_LENGTH('dbo.Notification','NextAttemptUtc') IS NULL
 ALTER TABLE dbo.Notification ADD NextAttemptUtc DATETIME2 NULL;
IF COL_LENGTH('dbo.Notification','LastError') IS NULL
 ALTER TABLE dbo.Notification ADD LastError NVARCHAR(500) NULL;
IF OBJECT_ID('dbo.CK_Notif_State','C') IS NULL
 ALTER TABLE dbo.Notification WITH CHECK ADD CONSTRAINT CK_Notif_State CHECK (State IN ('Pending','Sent','Failed'));
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID('dbo.Notification') AND name='IX_Notif_Pending')
 EXEC(N'CREATE INDEX IX_Notif_Pending ON dbo.Notification(State,NextAttemptUtc)');
COMMIT;
`,
    [down]:`-- Disposable rollback only. Loses retry metadata.
SET XACT_ABORT ON;
BEGIN TRAN;
DROP INDEX IF EXISTS IX_Notif_Pending ON dbo.Notification;
ALTER TABLE dbo.Notification DROP CONSTRAINT IF EXISTS CK_Notif_State;
ALTER TABLE dbo.Notification DROP COLUMN IF EXISTS NextAttemptUtc;
ALTER TABLE dbo.Notification DROP COLUMN IF EXISTS LastError;
COMMIT;
`,
    [test]:`-- Disposable database only.
SET NOCOUNT ON;
SET XACT_ABORT OFF;
DECLARE @p INT,@pl INT,@b BIGINT,@r INT;
BEGIN TRAN;
INSERT dbo.Project(AdoProjectId,Name) VALUES(NEWID(),N'test');
SET @p=SCOPE_IDENTITY();
INSERT dbo.Pipeline(ProjectId,AdoDefinitionId,Name) VALUES(@p,1,N'p');
SET @pl=SCOPE_IDENTITY();
INSERT dbo.Build(ProjectId,PipelineId,AdoBuildId,Status,Result) VALUES(@p,@pl,1,'completed','failed');
SET @b=SCOPE_IDENTITY();
INSERT dbo.NotificationRule(ProjectId,TelegramChatId) VALUES(@p,N'test');
SET @r=SCOPE_IDENTITY();
INSERT dbo.Notification(BuildId,RuleId,Kind) VALUES(@b,@r,'Failed');
UPDATE dbo.Notification SET NextAttemptUtc=SYSUTCDATETIME(),Attempts=Attempts+1 WHERE BuildId=@b AND State='Pending';
IF @@ROWCOUNT<>1 THROW 51021,'Expected one pending retry',1;
`+negative('duplicate notification',"INSERT dbo.Notification(BuildId,RuleId,Kind) VALUES(@b,@r,'Failed')",'2601,2627')
      +negative('bad role',"INSERT dbo.RoleMapping(AdGroup,Role) VALUES(N'g',N'Root')",547)
      +negative('bad state',"UPDATE dbo.Notification SET State='Bogus' WHERE BuildId=@b",547)
      +negative('orphan build',"INSERT dbo.Notification(BuildId,RuleId,Kind) VALUES(-1,@r,'Failed')",547)
      +negative('orphan scope',"INSERT dbo.UserProjectScope(AdGroup,ProjectId) VALUES(N'g',-1)",547)
      +'ROLLBACK;\n',
    [notes]:`# Notification retries on SQL Server 2019+

001 owns Notification, RoleMapping and UserProjectScope. Follow its unique
(BuildId, RuleId, Kind) key so each rule receives one alert per build and kind.
Architecture prose omits RuleId. Confirm this decision before release.
002 reserves NextAttemptUtc, LastError, IX_Notif_Pending and CK_Notif_State.
Require pristine 001 or a previous application of this exact 002. Check for
existing State values outside Pending, Sent and Failed before applying.

On a disposable database run 001, up twice, test (five PASS lines), backup
with checksum and verify, down, up, test and restore. Down loses retry data.
For real recovery restore a verified pre-change backup. Execution not verified.
`
  }
}

// Build the hosted gate from the legacy template with an explicit baseline branch.
export function verifier(source){
  const position=source.indexOf('  Invoke-FileCheck $up')
  const original=/  Invoke-Query \$db "IF OBJECT_ID.*DELETE FROM dbo.GateMarker;"/
  if(position<0||!original.test(source))throw Error('Unexpected SQL gate template')
  const branch=`  $reversal="IF OBJECT_ID('dbo.Notification','U') IS NOT NULL OR OBJECT_ID('dbo.RoleMapping','U') IS NOT NULL THROW 51003,'Reversal incomplete',1;"
  $script:log.Clear()
  Invoke-Query $db "SELECT CASE WHEN OBJECT_ID('dbo.Notification','U') IS NULL THEN 'new' ELSE 'existing' END"
  if ($script:log.Contains('existing')) {
    $baselineTables=$schema+" IF OBJECT_ID('dbo.UserProjectScope','U') IS NULL OR COL_LENGTH('dbo.Notification','RuleId') IS NULL OR COL_LENGTH('dbo.Notification','State') IS NULL THROW 51005,'Missing baseline objects',1;"
    $reversal=$baselineTables+" IF COL_LENGTH('dbo.Notification','NextAttemptUtc') IS NOT NULL OR COL_LENGTH('dbo.Notification','LastError') IS NOT NULL OR OBJECT_ID('dbo.CK_Notif_State','C') IS NOT NULL OR EXISTS (SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID('dbo.Notification') AND name='IX_Notif_Pending') THROW 51006,'Unexpected retry objects',1;"
    Invoke-Query $db $reversal
    $schema=$baselineTables+" IF COL_LENGTH('dbo.Notification','NextAttemptUtc') IS NULL OR COL_LENGTH('dbo.Notification','LastError') IS NULL OR OBJECT_ID('dbo.CK_Notif_State','C') IS NULL OR NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID('dbo.Notification') AND name='IX_Notif_Pending') THROW 51007,'Missing retry objects',1;"
  }
`
  return source.slice(0,position)+branch+source.slice(position).replace(original,'  Invoke-Query $db "$reversal DELETE FROM dbo.GateMarker;"')
}
