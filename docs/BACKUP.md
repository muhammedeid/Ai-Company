# Backup and restore

The office keeps its work in folders that Git ignores. If those folders are lost, the work is lost. A backup is one JSON file that you can copy somewhere safe.

**The file holds private conversations as plain, unencrypted text.** Store and share it accordingly.

## What is included

- `office/memory/private/`: the board, rooms, chats, activity, profile changes, worker journals and evidence.
- `projects/<id>/`: project files and generated deliveries.
- `office/company.json`.

## What is not included

- Employee pictures and display settings. They live in each browser.
- AI provider logins and settings under `.local/`.
- `*.lock`, `*.recovery`, `*.tmp`, `*.bak`, `.env*`, `.gitkeep`, `node_modules`, `.git` and `dist`. A delivery that used one of these names is missing after a restore.
- Files directly inside `projects/`.
- Symbolic links, hard-linked files and names that are not portable to Windows. The CLI lists them, and the web screen shows their number on a local connection.
- Files tracked by Git, such as roles and skills. Git already keeps them.

A board edited only with `scripts/board.mjs`, before the office ever started, is in `office/board/tasks.json` and is not included.

## Commands

Run them in the office folder. The same backup can be downloaded and checked from **Settings**.

```
node scripts/backup.mjs create [FILE]
node scripts/backup.mjs verify FILE
node scripts/backup.mjs restore FILE
node scripts/backup.mjs restore FILE --apply
```

- `create` saves to `office/backups/` by default and never overwrites a file.
- `verify` checks every entry and writes nothing.
- `restore` is a dry run. It lists what would be added, replaced and kept.
- `restore --apply` needs the office stopped. It refuses while port 4317 answers or a write lock is live.

Restore is not available over the web API.

## What restore does

1. Checks the whole file before the first write: format, limits, checksums, paths, board, profiles and company settings.
2. Saves the current data to `office/backups/pre-restore-<time>.json`.
3. Replaces files one at a time, with the board last. Current files that the backup does not have are kept, never deleted.
4. Rolls the changes back if a write fails.

If the computer stops in the middle of a restore, run `--apply` again with the same backup, or restore the safety copy. Files that the interrupted run added stay in place.

A batch that was running when the backup was made shows as interrupted. It sends nothing until you preview and confirm a new batch.

Safety copies are not removed automatically.

## Limits

| | Files | Data |
| --- | --- | --- |
| Web screen and API | 2,000 | 64 MiB |
| Command line | 10,000 | 256 MiB |

## Consistency

The office refuses a download while a batch is running or stopping. Files are read while the board lock is held, and the server handles no other request during that time. Each JSON store is replaced by rename, so a file is never half written.

Rooms, chats and journals have their own locks. A separate script that writes while a backup is being made can leave two files from slightly different moments. Do not run maintenance scripts during a backup.
