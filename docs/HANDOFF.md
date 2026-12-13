# One task per worker

1. Inspect `node scripts/company.mjs next`. The output is a proposal and has no side effects. Pick an isolated checkout and review the proposed data destination.
2. The coordinator claims the card with `node scripts/board.mjs set P01 doing`. Stop on conflict. Replace P01 with the chosen ID in every command.
3. Inspect `node scripts/company.mjs brief P01`. Share only the reviewed packet and allowed inputs with an owner-authorized worker. In OpenCode, select the existing Instinct model and the matching role. A local API address does not establish where inference takes place.
4. Test the result independently. If blocked, record `node scripts/board.mjs set P01 waiting "State the unresolved issue"`. For rework, return to todo with a follow-up note if needed.
5. After verification use `node scripts/board.mjs done P01 "Summarize the evidence on one line"`. The next brief carries the result, so omit secrets and identifying data.

## Small-model prompt

> Read CLAUDE.md and the supplied assignment. Use only the stated files and required local context. Implement the smallest complete change. Run the specified checks. Do not call providers, install packages, send, publish, delete, deploy or spend. Stop for missing authorization or conflicting scope. Return the changed paths, checks, observed results, unresolved issues and a one-line handoff. Leave board updates to the coordinator.

## Agent selection

Use `claude --agent project-manager` for a dedicated Claude Code session or ask the main session for the matching specialist. Start a new session after regenerating agents. In OpenCode, mention a role such as `@backend-developer` with the reviewed task packet. OpenCode profiles are subagents and inherit the selected model. The Claude model field applies only to Claude Code. Do not assume an account has access to a suggested model.

The coordinator needs only the role, one skill and current card. Do not attach the entire repository or full chat history to every request.
