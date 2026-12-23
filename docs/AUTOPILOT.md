# Project mandate

Status: approved by the owner on 2026-12-23. Stage 1 is built and tested with
stand-in replies. No live project has run under a mandate yet.

## Goal

The owner sends an idea and receives a finished result at a high standard. The
owner is a DevOps engineer and should not have to judge code in every stack.
The orchestrator takes the technical decisions and brings only important ones.

## Without a mandate

The Office plans, assigns, routes by risk, reviews and limits revisions. It then
stops after each batch. The owner previews every batch, starts reviews and
accepts every task. This manual flow is unchanged. Employees write files as text.
The Office does not build or run their code on its host.

## Who decides

| Decision | Orchestrator | Owner |
| --- | --- | --- |
| Tasks, order, employee and model | Decides and records why | Can change it |
| Technology for the project | Recommends with a reason and the alternative | Confirms once with the plan |
| Reviews and revisions | Starts them within the limits | Sees them in the log |
| Ordinary task passes every gate | Accepts it | Can reopen it |
| Security, access, payments, private data, databases | Prepares evidence and a recommendation | Decides |
| Scope change, or more requests than agreed | Stops and asks | Decides |
| Push, merge, publish, deploy, delete, spend, new access | Never | Decides each one |
| Final result | Presents it with evidence | Accepts it |

## How one project runs

1. The owner writes the idea. The orchestrator asks at most three questions in
   plain language, each with a recommended answer.
2. The owner approves one mandate: project, goal, providers and a maximum number
   of requests. It covers nothing else, expires and can be stopped at any time.
3. The orchestrator repeats: choose ready work, run it, check it, review it, then
   accept, revise or change the approach.
4. It asks the owner only for a row in the table that belongs to them. A question
   states the decision, the recommendation and what happens in each case.
5. It presents the result, the evidence and every decision it took.

## Gates before the orchestrator accepts a task

- Every acceptance criterion has evidence.
- Automatic checks pass. Missing evidence never counts as a pass.
- An independent reviewer approves, from a different provider than the author
  when one is available. [Round 1](COMPARISON-P5.md) supports using both.
- The task is not in a category reserved for the owner.
- Revisions stay within the existing limit. A repeated failure changes the
  approach once, then goes to the owner.

## Stages

1. **Decide and continue. Built.** Mandate, loop, decision log and one list of
   important decisions.
2. **Prove it works. Partly built.** Builds run on GitHub Actions. Once the owner
   publishes a revision and tracks it, the orchestrator watches the result, sends a
   compile failure back to its author and accepts code after a pass for the exact
   files. See [the build gate](DELIVERY-CI.md). Publishing is still a separate owner
   step for each revision. Code without a passed build waits for the owner.
3. **Learn.** Use accepted, revised and failed work to choose the provider for each
   kind of task.

## Approved limits

- The orchestrator may accept ordinary documents and plans that pass every gate.
- One mandate allows up to 30 requests. More needs the owner.
- Isolated builds run on GitHub Actions, in a private repository for a private project.

## How it is enforced

- `apps/api/src/mandate.mjs` holds the rules. The start approval names the project's
  brief, repository and task list. If any of these changes, work pauses.
- Each request checks the approval again and is counted before it is sent. A
  mandate lasts seven days. After a restart it waits for the owner to continue.
- The orchestrator requires at least one independent review, even for roles that
  normally need none. With Antigravity allowed and connected, it reviews ordinary
  work that Claude wrote. Risky work stays on Claude.
- The shared Instinct bot is never used under a mandate.
- The same step may fail twice. After that, or after two revisions, it goes to the
  owner. Three failed runs in a row pause the mandate.
- Accepted work is recorded as `Orchestrator accepted`, separate from
  `Owner accepted`. The project page lists it under "Accepted without you", and the
  owner can ask for a change while the mandate is valid. Work that the owner already
  accepted on top of it blocks that change.
- A developer's delivery counts as code even when it contains only Markdown.
