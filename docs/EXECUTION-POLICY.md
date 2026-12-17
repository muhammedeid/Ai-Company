# Execution policy

The Office selects a model using the existing routing rules. The server then resolves the allowed harness for that selection. Room previews bind the execution policy to the existing one-use ticket. Batch previews include the policy in the revision hash, including review and rework steps. Direct chat still requires consent on each remote message.

| Selection | Execution | Maximum model requests per item |
| --- | --- | --- |
| Saved reply | Local reuse | 0 |
| Sonnet, Opus or Haiku | Restricted Claude CLI | 1 |
| Configured agy model | Antigravity plan mode | 1 |
| Instinct | Shared Telegram bot through the local HTTP wrapper | 1 |

The limit counts logical requests, excluding status and authentication checks. The Office may write approved drafts. No text adapter is granted project write access or command execution through this policy. These restrictions describe adapter permissions and do not provide OS isolation. Unknown models and mismatched harnesses fail closed. No automatic fallback or retry is added. Existing role permissions, consent, availability and quota checks remain in effect.

## Verify

Run `node tests/harness.test.mjs` and `node tests/isolation.test.mjs`, then the full project tests. Inspect a room preview and a batch preview in both languages before approving. A local saved reply must require zero model calls.

## Optional local isolation probe

With a trusted local Linux image tagged `node:22-alpine` and a local Docker daemon, run `node scripts/check-isolation.mjs --probe`. This explicitly starts a disposable container by local image ID with a synthetic script, no project mounts and no network. It never pulls an image or invokes a model. Windows requires Linux container support. The probe targets the standard local daemon socket only.

A passing probe does not authorize an agent. Native agent and FreeHand execution remain unavailable. A future runner must separately enforce workspace boundaries, resource limits, controlled model access, artifact review and cancellation. Do not expose the Docker socket to the Office web application.

## Rollback

Stop the Office when idle. Restore edited source files from the installation backup and move the added files listed in the manifest out of the checkout. Rebuild the web app before restarting. No board, provider login or project migration is required.
