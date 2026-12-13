# Routing and token budget

## Provisional preferences

| Route | Candidate work | Availability rule |
| --- | --- | --- |
| Local scripts | Validation, generation and task sequencing | Prefer whenever deterministic |
| instinct | Bounded implementation and test writing via OpenCode | Owner confirms the exact provider/model and where data goes |
| google-fast | Tracking, summaries and documentation | Confirm the Antigravity CLI and available model |
| google-plan | Requirements and UI decisions | Confirm the selected plan permits the model |
| claude-standard | Reviews, DevOps and data work | Use an authorized Claude Code session |
| claude-opus | Hard architecture decisions | Check availability and reserve for justified cases |

office/routing.json stores preferred labels. No model is invoked by the starter. OpenCode inherits the operator's selection. The Claude aliases in the profile support direct Claude Code use. An unverified, unavailable or exhausted route waits. Credentials and account sessions stay with their providers.

## Selection policy

1. Check allowed data destination, checkout, tools and approval first. Prefer a script.
2. Choose the smallest approved candidate that passed the relevant fixture. Provide one role, goal, skill, paths, direct results and checks.
3. Cap active work at two by default. Permit at most two retries for non-destructive, repeatable failures. Stop on unknown payment exposure, permission errors, quota exhaustion or ambiguous side effects.
4. Ask before changing destination or spending. Never convert subscription exhaustion into paid API use.
5. Compare independent pass rates, elapsed time, reported tokens and rework on the same five examples. Keep model names configurable. Never claim a route is best without measurements.
