# Host provider profile

Use one optional file per Office checkout. Install dependencies, build the web app and sign in to the desired native tools as the Office host user. Run from the repository root on Windows or Ubuntu.

```sh
node scripts/office-portable.mjs --save-profile --claude --agy=gemini-4-hydrogen-medium
node scripts/office-portable.mjs --profile --check
node scripts/office-portable.mjs --profile --start
```

Saving creates `.local/providers.json` exclusively. It does not probe providers or start Office. Edit the file on the host to change choices and restart when idle. Copy only this file to a new checkout after reviewing it. Keep credentials, native executable paths and sessions on each host. The file is ignored by Git.

```json
{
  "version": 1,
  "claude": true,
  "instinct": false,
  "agy": "gemini-4-hydrogen-medium"
}
```

Use null for a disabled Antigravity model. Profile model IDs allow 1–80 ASCII letters, digits, dots, underscores and hyphens starting with a letter or digit. For model labels with spaces use the original CLI flags instead. Never put a secret in the model field.

Add `--instinct` when saving to opt into the local wrapper for the shared bot. Use only non-confidential data. Profile mode replaces inherited enable switches. It cannot be combined with provider overrides or setup. Without `--profile` the original CLI behavior remains unchanged.

Checks probe enabled providers only in profile mode. They cannot verify quota or approve sending. The profile grants no remote access. Office still listens on loopback.
