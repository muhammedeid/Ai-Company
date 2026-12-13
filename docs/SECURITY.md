# Owner controls

The local starter is a single-user planning tool. Its profile rules guide model behavior. They do not enforce OS isolation or production access control. The CLI trusts the local account. The default extra spend is zero and no provider runs automatically.

## Before a live run

- Confirm the exact service, model, subscription limits and data destination. Review the minimum file list. Use only non-sensitive synthetic data in the first trial.
- Provision an isolated, low-privilege checkout. No company-wide host mounts, production credentials or unrestricted network. Enforce tool scope, deadlines, output limits and cancellation outside the prompt.
- Use official local sign-in or a secret manager. Never copy login state, keys or passwords into the office, project, prompt, generated profiles or logs.
- Require explicit owner approval before outbound sharing, publishing, external work items, Git writes, PR creation, merge, deployment, destructive changes, expanded privileges and spending.
- Bind each approval to one actor, project, destination, action, cost ceiling, revision, digest and expiry. Consume once. Recheck immediately before dispatch. If uncertain, pause.
- Preserve minimal audit events without raw prompts or secrets. A project may never inherit another project's grants.

## Network policy

Keep local tools on loopback. For the future mobile client, use private HTTPS access with owner authentication, short-lived sessions, origin checks and CSRF protection. Do not expose a CLI, raw board folder or model endpoint to the public internet. Offline clients may read cached static UI only. Never queue approvals for later replay.
