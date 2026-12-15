# Run only on a fresh Windows GitHub-hosted runner. No connection input.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or $env:RUNNER_OS -ne 'Windows') {
  throw 'A hosted Windows job is required.'
}
$instance = 'Gate' + [guid]::NewGuid().ToString('N').Substring(0,16)
$db = 'MigrationCheck'
$backup = Join-Path $env:RUNNER_TEMP "$instance.bak"
$stage = 'LocalDB setup'
$server = "(localdb)\$instance"
$script:log = [System.Collections.Generic.List[string]]::new()

function Invoke-Query([string]$Database,[string]$Sql) {
  $conn = [System.Data.SqlClient.SqlConnection]::new("Data Source=$server;Initial Catalog=$Database;Integrated Security=True;Pooling=False;Connect Timeout=30")
  $conn.add_InfoMessage({param($source,$event) $script:log.Add($event.Message)})
  try {
    $conn.Open()
    foreach ($part in [regex]::Split($Sql,'(?im)^[ \t]*GO[ \t]*(?:--[^\r\n]*)?\r?$')) {
      if (-not $part.Trim()) {continue}
      $cmd = $conn.CreateCommand()
      $cmd.CommandText = $part
      $cmd.CommandTimeout = 45
      $reader = $cmd.ExecuteReader()
      try {
        do {
          while ($reader.Read()) {
            if ($reader.FieldCount -gt 0) { $script:log.Add([string]$reader[0]) }
          }
        } while ($reader.NextResult())
      } finally { $reader.Dispose() }
    }
  } finally { $conn.Dispose() }
}

function Confirm-Stage([string]$Label) {
  Write-Host "PASS $Label"
  Add-Content -LiteralPath $env:GITHUB_STEP_SUMMARY -Value "- PASS $Label"
}
function Invoke-FileCheck([string]$Name) {
  $script:stage=$Name
  $script:log.Clear()
  $sql = Get-Content -Raw -Encoding UTF8 -LiteralPath "db/$Name.sql"
  if (-not $sql.Trim() -or $sql -match '(?im)^\s*(:|!!|USE\s|GO\s+\d)') {throw 'Unsupported script or database switch.'}
  Invoke-Query $db $sql
  $lines = ($script:log -join [Environment]::NewLine) -split '[\r\n]+'
  if ($lines -match '(?i)^\s*(?:\[)?(?:FAIL(?:ED|URE)?|ERROR)\b') {throw 'Test reported a failure.'}
  if ($Name -eq 'test_002') {
    $count=@($lines -match '(?i)^\s*\[?PASS\b').Count
    if ($count -lt 4) {throw 'Expected at least four explicit PASS results from constraint tests.'}
    Confirm-Stage "Constraint test results ($count)"
  }
  Confirm-Stage $Name
}

try {
  Add-Content -LiteralPath $env:GITHUB_STEP_SUMMARY -Value "## SQL migration checks for $env:GITHUB_SHA"
  & SqlLocalDB.exe create $instance
  $ready=$false
  foreach ($attempt in 1..3) {
    try {
      & SqlLocalDB.exe start $instance
      Invoke-Query master 'SELECT 1'
      $ready=$true
      break
    } catch {
      if ($attempt -eq 3) {throw}
      Start-Sleep -Seconds 5
    }
  }
  if (-not $ready) {throw 'Could not start private LocalDB instance.'}
  Invoke-Query master "CREATE DATABASE [$db]"
  Invoke-Query $db "IF CAST(SERVERPROPERTY('ProductMajorVersion') AS int)<15 THROW 51000,'SQL Server 2019 or newer required',1;"
  if (Test-Path -LiteralPath 'db/001.sql') {Invoke-FileCheck '001'}
  $stage='Baseline 001 and Project.Id INT'
  Invoke-Query $db "IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID('dbo.Project') AND name='Id' AND system_type_id=56) THROW 51001,'Missing baseline dbo.Project.Id INT',1;"
  Confirm-Stage $stage
  $up='002_notify_rbac_up'
  $down='002_notify_rbac_down'
  $schema="IF OBJECT_ID('dbo.Notification','U') IS NULL OR OBJECT_ID('dbo.RoleMapping','U') IS NULL THROW 51002,'Missing migration tables',1;"
  Invoke-FileCheck $up
  Invoke-Query $db $schema
  Invoke-FileCheck $up
  Invoke-Query $db $schema
  Confirm-Stage 'Repeated forward migration'
  Invoke-FileCheck 'test_002'
  $stage='Backup and verification'
  Invoke-Query $db "CREATE TABLE dbo.GateMarker (id int PRIMARY KEY); INSERT dbo.GateMarker VALUES (1);"
  Invoke-Query master "BACKUP DATABASE [$db] TO DISK=N'$backup' WITH CHECKSUM; RESTORE VERIFYONLY FROM DISK=N'$backup' WITH CHECKSUM;"
  Confirm-Stage $stage
  Invoke-FileCheck $down
  Invoke-Query $db "IF OBJECT_ID('dbo.Notification','U') IS NOT NULL OR OBJECT_ID('dbo.RoleMapping','U') IS NOT NULL THROW 51003,'Reversal incomplete',1; DELETE FROM dbo.GateMarker;"
  Confirm-Stage 'Reversal verified'
  Invoke-FileCheck $up
  Invoke-Query $db $schema
  Invoke-FileCheck 'test_002'
  $stage='Restore and verification'
  Invoke-Query master "RESTORE DATABASE [$db] FROM DISK=N'$backup' WITH REPLACE, CHECKSUM;"
  Invoke-Query $db "$schema IF NOT EXISTS (SELECT 1 FROM dbo.GateMarker WHERE id=1) THROW 51004,'Restore marker missing',1;"
  Confirm-Stage $stage
} catch {
  $reason = $_.Exception.GetBaseException().Message -replace '[\r\n]+',' '
  throw "SQL gate failed during $stage. $reason"
} finally {
  if (Get-Command SqlLocalDB.exe -ErrorAction SilentlyContinue) {
    & SqlLocalDB.exe stop $instance -k
    & SqlLocalDB.exe delete $instance
  }
}
