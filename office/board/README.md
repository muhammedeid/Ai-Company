# Board operations

Use the CLI from the project root. Project ID company is reserved for the implementation backlog. Task IDs are stable. P numbers refer to plan cards. T numbers refer to added tasks.

```powershell
node scripts/board.mjs list company
node scripts/board.mjs add qa-engineer "Verify scope and a failure case"
node scripts/board.mjs add code-reviewer "Review the QA evidence" company T001
node scripts/board.mjs set T001 doing
node scripts/board.mjs set T001 waiting "Missing fixture"
node scripts/board.mjs set T001 doing
node scripts/board.mjs done T001 "Both synthetic cases passed in the isolated run"
```

Substitute the actual IDs printed by add. Record only verified results. Use `set ID todo` to return unfinished work. Waiting releases a slot and requires a reason. Only a claimed task can finish. Completed tasks are final. Record rework as a new task.

A claim requires all dependencies to be done. The initial global limit is two. Multiple prerequisites are earlier task IDs from one project, separated by commas without spaces.

The board uses an exclusive writer lock and a same-directory temporary file. A busy writer means retry later. On a stale lock, stop writers, verify the original JSON and obtain owner approval before clearing the lock. Never reset malformed data. The seed command only adds missing plan cards and preserves progress.
