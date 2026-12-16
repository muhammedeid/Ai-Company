# Portable Office with Antigravity

Use a trusted, writable checkout with Node 22.13+ matching package.json. Copy source and the lockfile to the new device, including the new scripts, provider, tests and deploy directory. Keep private board data, provider sessions, environment files, dependencies, build outputs, local test directories and backups out of the transfer. Use a separate, approved recovery process if existing project history is required. Running a fresh checkout starts a separate office. To share one board, open the hosted office from the laptop.

## Setup

Run npm ci once on a new device. From the checkout root run the following as the owner. The setup command checks source anchors, creates adjacent .before-agy.bak files on first install, connects the provider, runs an isolated mock test and builds the web app. It does not install vendor software, sign in, send prompts or restart the existing Office.

    node scripts/office-portable.mjs --setup --check

On Windows x64 the optional command below downloads the pinned Google release into .local/agy/bin and verifies SHA-512 before writing. It stops on a changed release or an existing different executable. It does not change PATH. If using this copy, replace agy in the commands below with .local\agy\bin\agy.exe. A verified local binary is specific to this checkout. Do not commit or transfer it.

    node scripts/install-agy-win.mjs

For other platforms or a newer release, install the native Antigravity CLI from https://antigravity.google/docs/getting-started/ and sign in under the account that runs Office. The editor alone is insufficient. On a headless host use agy login --no-browser if permitted by the account. Run these in a private terminal.

    agy login
    agy login --status
    agy models

Set AI_COMPANY_AGY_PATH to the absolute path to a trusted native agy.exe or agy if needed. Use the real executable rather than a script or symlink. The launcher checks the Windows user installation under LOCALAPPDATA/agy/bin, the verified Windows x64 copy inside the checkout, .local/bin and .antigravity/bin in the home directory, plus /usr/local/bin and /usr/bin on Unix. A changed executable requires an Office restart. On Windows CMD you can locate the executable with where agy.exe. On Linux use command -v agy. Use the exact supported model name from agy models. The placeholder below must be replaced. Disable extra usage and verify quota in each provider before approving a request. The Office cannot enforce billing or verify the remaining balance.

    node scripts/office-portable.mjs --check --agy="MODEL NAME"
    node scripts/office-portable.mjs --start --agy="MODEL NAME"

Close the previous Office instance in its own console first. Add --claude for Claude Code and --instinct for the local shared bot. Omit both to isolate Antigravity. These flags enable availability only. An inherited provider enable variable can also enable a provider, so start with a clean environment. For Claude use AI_COMPANY_CLAUDE_PATH when the executable is outside the home .local/bin directory. Instinct requires a separately provisioned wrapper on the same host at 127.0.0.1 port 8000. Confirm its destination and check with node scripts/check-instinct.mjs. Use only synthetic, non-confidential prompts for that shared route.

## Verification

Open http://127.0.0.1:4317 on the same machine. Pair using the code shown on the private terminal. In employee chat select Antigravity and inspect the model. In a task room choose the agy model and preview the rendered prompt. In Worker choose antigravity for a fixed batch. Start with one synthetic task, reuse off. Inspect the payload and approve only the displayed destination and context. Model availability and login do not prove a successful answer.

Smart mode uses Antigravity for planning and routine work only after explicit selection. If selected but unavailable, those tasks wait. Shared Instinct remains a separate opt-in. The Claude call limit counts Claude only. Team review and AI planner generation still use Claude. As-planned Google tasks need an exact match between the configured task model and enabled Antigravity model. Only one Antigravity model is enabled per process. This is static policy, not learned routing.

The runtime uses a separate temporary directory, minimal environment, restricted settings, strict permissions and one stream-json user event. Only a successful one-turn text response with the expected event types is accepted. Vendor CLI versions may differ. Verify the installed version in an isolated profile with no hooks or extensions. CLI controls do not replace OS isolation. Provider-side history may still be retained. Stop on unsupported options, quota errors or unrecognized events. Do not relax permissions. See https://antigravity.google/docs/cli/headless and https://antigravity.google/docs/cli/reference/.

## Server

Use deploy/office/README.md for HTTPS, owner authentication and TCP forwarding. Run the CLI and Office under a dedicated non-administrative service identity with its own authorized provider login. Never copy laptop credentials. Enable only approved destinations. For noninteractive startup after the build, inject AI_COMPANY_TOKEN from a secret manager and set AI_COMPANY_ENABLE_AGY=1, AI_COMPANY_AGY_MODEL and AI_COMPANY_AGY_PATH for the Office service only. Use node scripts/office-portable.mjs --start. Keep gateway certificate material isolated from this process. Fully offline servers cannot reach cloud providers. Use local/manual mode there.

To disable the integration stop Office, unset the provider enable variables and restart without provider flags. To restore source review the adjacent backups against any later changes before restoring, then rebuild. Never commit backups or runtime data.

## Shared diagnostic for every provider

Run node scripts/office-portable.mjs --check on the computer that runs Office. It reports local availability and whether the supplied launch flags or environment request each route. It does not read the settings of a running server. Checks never send work or switch providers. New integrations must add a check to scripts/provider-checks.mjs. Launch from one host to share a board. After the authenticated gateway is configured, open its same HTTPS address on both devices, sign in and confirm that a test task created on one device is visible after refresh on the other. Never copy provider sessions to a browser.

## AI Providers in Settings

After running portable setup and restarting the host, open Settings and find AI Providers. The list shows the running host's enabled routes. Disabled entries stay off until the service is restarted with the intended flags. Expand Connection setup to see the flag for each provider. Sign in with the provider on the host. Never paste a provider credential into the settings panel.

Check connections runs a status check only for enabled providers. It does not send a task, test generation or confirm quota. A listed model is a configured option, not a guarantee of a working account. Refresh status after changing host configuration.

The room selector sets a preference for this unlocked session on this device. A task with an assigned model keeps its plan. A manual choice in a room takes priority. If a configured model is unavailable the room requires a manual choice. Locking or reloading clears the preference. Model selection never starts a batch or sends a message.
