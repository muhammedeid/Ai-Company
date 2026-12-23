# Project mandate

Status: approved by the owner on 2026-12-23. Stage 1 is built. The first live project
ran on 2026-12-23: four tasks, eight requests, one owner decision. It finished with a
page that scrolled sideways on a phone and a test report that listed the problem. The
defect loop and the page preview below were added because of that run. They are tested
with stand-in replies, not with live providers.

## Goal

The owner sends an idea and receives a finished result at a high standard. The
owner is a DevOps engineer and should not have to judge code in every stack.
The orchestrator takes the technical decisions and brings only important ones.

## Without a mandate

The Office plans, assigns, routes by risk, reviews and limits revisions. It then
stops after each batch. The owner previews every batch, starts reviews and
accepts every task. This manual flow is unchanged. Employees write files as text.
The Office does not build or run their code on its host. A page runs only in the owner's
browser when they open its preview.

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
- Tests that cover the work report no open defect.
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
- A test or evidence task that covers a developer's work returns its defects as a list,
  not only as text. Open defects go back to the developer, then the work is reviewed
  and tested again. Each round uses about four requests.
- Finished code waits for these tests before the owner is asked. If a test cannot
  run, the owner is asked anyway and sees that the test is stuck.
- Testing again because the code changed does not use up a test task's own revision
  limit. The developer's limit keeps the loop bounded.
- After two revisions, open defects go to the owner, who can order another fix or
  accept them as they are. A project cannot finish while a defect is open.
- The shared Instinct bot is never used under a mandate.
- The same step may fail twice. After that, or after two revisions, it goes to the
  owner. Three failed runs in a row pause the mandate.
- Accepted work is recorded as `Orchestrator accepted`, separate from
  `Owner accepted`. The project page lists it under "Accepted without you", and the
  owner can ask for a change while the mandate is valid. The owner can also reopen work
  they accepted. Later work that the owner accepted on top of it blocks the change.
- A developer's delivery counts as code even when it contains only Markdown.

## Page preview

"Try the page" runs a delivered HTML page with its own CSS and JavaScript at phone and
computer width. It reports sideways scrolling, an empty page, script errors, missing
files and blocked external addresses. "Ask for a fix" copies these into a change request.
It uses no requests.

- The page runs in the browser, in a sandboxed frame without an origin. It cannot
  read the Office, its sign-in or other projects. Ordinary requests, external files and
  leaving the frame are blocked. Browsers do not apply this block to WebRTC, so the
  preview removes it for ordinary pages, but a page built to evade this could still
  send out what is typed into it. Use made-up data only.
- `apps/api/src/page-preview.mjs` serves only the files of that one delivery, at a
  random address that expires after 30 minutes.
- It runs plain HTML, CSS and JavaScript. Projects that need a build step, such as
  React or .NET, still need GitHub Actions.
- The check runs when the owner opens the preview. The orchestrator does not run it by
  itself, and it does not count as a passed build.

Each code delivery also says whether GitHub Actions built this exact revision and who
reviewed it. A project without a linked repository has no build.
