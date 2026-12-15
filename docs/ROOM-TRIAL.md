# Hands-on acceptance run

Use a disposable project with fictional data. Stop the previous server with Ctrl+C. Pull the current main branch, then start with `npm run start:claude`. Pair locally. Never share the code or authentication output.

| Step | Action | Expected result |
| --- | --- | --- |
| 1 | Office → DevOps → Assign or resume a task. Create project `ops-lab-1`, brief “Release an internal IIS dashboard to staging”. | The assignment form selects DevOps. |
| 2 | Enter “Prepare a staging release plan” and open the room. Pick Sonnet if configured. | The task appears with its ID, employee and assignment. |
| 3 | Press Check sign-in. | The office checks only CLI authentication. No message, room event or attempt is spent. A signed-in status does not confirm quota. |
| 4 | Import `docs/sample-release.md` from this checkout under Project files. Confirm, search for `/health`, select the file and use the matching passage. | The excerpt contains the health check. Inspect it, then attach it. |
| 5 | Ask “Which release checks are mandatory? Give the rollback trigger.” Preview only. | Confirm the role, brief, task and excerpt. Nothing is sent until you approve. |
| 6 | Optional live call. Check usage limits, turn off extra usage and approve once. | A reply in the room should cover the health endpoint and rollback. No deployment runs. |
| 7 | Invite QA, hand off room leadership, then open QA's tasks and choose this room. Choose Request review, draft and preview. | Both seats and the same messages are visible. The preview should include the DevOps response. Sending a review is a separate optional call. |
| 8 | Add a local note, preview a follow-up, then switch to another project. | Local notes stay out of the preview. The other project has its own files and room. |
| 9 | Return, edit the project name, move the disposable project to Trash, then restore it. | The room transcript and browser snapshots return. Do not archive real work for this exercise. |

Without a provider, use Pasted reply to supply a synthetic answer for step 6. Previewing a provider request requires a configured provider. A pasted reply tests persistence only.

## If sign-in fails

In a second CMD window in the same checkout run `npm run check:claude`. Use the same Windows profile and any executable override used at startup. It prints a numeric version and a status code for the configured native binary. It does not call a model. If you share the result, copy only the line beginning with `Claude Code |`.

- update-required — the detected version predates restricted mode. Update the native CLI, then check again.
- unsupported-options — the sign-in command rejected both placements of the same safety flags. Check the configured binary. Model requests retain all restrictions.
- launch-failed or timeout — verify the executable can run as this user and finishes within 20 seconds.
- cli-error or invalid-response — inspect `claude auth status` locally. Do not post its output.


- Disabled — stop the server and use `npm run start:claude`.
- Missing — use `where claude.exe` in CMD. Set `AI_COMPANY_CLAUDE_PATH` to the absolute trusted native executable before starting. A shell wrapper or a link is not accepted.
- Signed out — run `claude auth login` under the same Windows profile and recheck.
- Other login — use Claude.ai login for the office. The app does not use API-key authentication for Claude.
- Unavailable — check `claude --version` and `claude auth status` locally. The isolated app does not inherit custom config directories. Do not paste the output into the chat.

The login check uses the same isolated environment as model requests. No raw CLI output is returned to the browser. Room questions use a new request each time with bounded context. The room does not execute code.
