# Try the office before merging

Use a separate folder so the office you use today and its private data stay untouched. Stop that office first, because both use port 4317. You need Node.js 22.13 or later.

## Start

```
git clone --branch Devopus5.6 https://github.com/muhammedeid/Ai-Company.git Ai-Company-Test
cd Ai-Company-Test
npm ci --ignore-scripts --no-audit --no-fund
npm start
```

Open http://127.0.0.1:4317 and enter the eight digits from the terminal. After a refresh or lock, press Enter in the terminal for a new code.

To update the folder later, stop the office with Ctrl+C, then run:

```
git pull
npm ci --ignore-scripts --no-audit --no-fund
npm start
```

## Without AI

| Step | Expected result |
| --- | --- |
| 1. On Home choose **Describe your project** and write a brief in Arabic. | A plan appears. Nothing is sent to an AI. |
| 2. Review, approve and save, then open the first ready task. | The task room opens. |
| 3. Set the action to **Pasted reply**, paste a test reply and save it. | The reply appears in the room history. |
| 4. Refresh the page, press Enter in the terminal and sign in again. | The project and the reply are still there. |
| 5. In **Settings** download a backup, then check that file. | The file is reported as valid. |
| 6. Stop the office with Ctrl+C. Run `node scripts/backup.mjs restore FILE`. | A list of changes. Nothing is written without `--apply`. |
| 7. Try Arabic, English, dark mode and a narrow window. | Pictures stay whole and nothing scrolls sideways. |

## With AI

Do this only after the first part passes. Use a synthetic task. It uses your own subscription.

1. Stop the office. `npm start` always runs without AI. Run `npm run start:all` for Claude, Instinct and Antigravity, or `npm run start:claude` for Claude only.
2. In **Settings** choose **Check connections**. Each one should show as ready. Start the Instinct wrapper first if you use it. It forwards to a shared bot, so send it synthetic text only.
3. Open a task room, preview the exact request, consent and send one request.
4. In **Runs & deliveries** use the Economy preset with one task. Wait for the batch-ended message, then review the file before accepting it.

A green automatic check does not replace this part. One live Claude task passed on Windows. Instinct and Antigravity each answered one chat message there.
