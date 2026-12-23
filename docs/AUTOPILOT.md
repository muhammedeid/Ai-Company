# Project mandate: proposal

Status: proposed 2026-12-23. Nothing here is built. The current rules stay in
force until the owner approves this change.

## Goal

The owner sends an idea and receives a finished result at a high standard. The
owner is a DevOps engineer and should not have to judge code in every stack.
The orchestrator takes the technical decisions and brings only important ones.

## What happens today

The Office plans, assigns, routes by risk, reviews and limits revisions. It then
stops after each batch. The owner previews every batch, starts reviews and
accepts every task, including work in stacks they do not know. Employees write
files as text. The Office does not build or run their code on its host.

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

1. **Decide and continue.** Mandate, loop, decision log and one list of important
   decisions. Test with stand-in replies before any live request.
2. **Prove it works.** Build and test deliveries in an isolated runner. Until this
   exists, code tasks lack real evidence, so the owner still accepts them.
   Automatic acceptance starts with documents and plans.
3. **Learn.** Use accepted, revised and failed work to choose the provider for each
   kind of task.

## Open decisions

1. May the orchestrator accept ordinary tasks that pass every gate?
2. What is the request limit for one mandate? Suggested: 30.
3. Where do isolated builds run: a local Linux container or GitHub Actions?
