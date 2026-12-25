# Smart planning

Status: built on 2026-12-23. [Real models](#first-plans-with-real-models) have planned projects this way since then.
The short path of 2026-12-25 is tested with stand-in replies only.

## What it does

The owner writes an idea. The orchestrator turns it into tasks that the Office can
really deliver, and an independent reviewer checks the plan before the owner sees it. A [small plan](#the-path-of-the-work) skips that reader.

1. **Understand.** One request returns a short summary and up to three questions. Each
   question has options and a suggested answer. Questions about technology are not allowed,
   because the planner decides that. A clear idea has no questions.
2. **Plan.** The planner chooses the technology, with a reason and an alternative, and
   splits the work. Every task has an owner role, acceptance criteria and the tasks whose
   files it needs. What does not fit the first version is listed for later. Each task also names
   its maker with a reason, and a visual project gets a look direction of up to two lines.
   [Autopilot](AUTOPILOT.md#who-makes-what) explains the makers.
3. **Office checks.** Without any AI, the Office checks roles, order, tests after code and
   the number of requests that the plan will cost.
4. **Independent check.** Another model reviews the plan, from another provider when one is
   connected. Its findings go back to the planner once. It may add a second idea for the look,
   which stays an option for the maker.
5. **Save.** The owner reads the plan, can edit any task, and saves it. Nothing reaches the
   board before that, and saving does not start any work.

## Consent and limits

- One consent names both models and covers one idea, with at most six requests. A normal
  run uses three or four.
- The shared Instinct bot is never offered for planning.
- An unusable plan is repaired once. A provider failure stops the session. The owner decides
  whether to try that step again.
- The session is kept in the memory of the Office for a day. Leaving the screen is
  fine. Restarting the Office loses an unsaved plan.
- When the improved plan still breaks a rule that the Office checks by itself, such as code
  without a tester after it, the planner gets one more round inside the same limit.
- An improved plan is not read by the reviewer a second time. The screen says so.
- The screen names the word that sends a task back to the owner. A word in the idea holds
  every task, even when it is only an example such as a service called payments.
- Words about running systems, such as deploy, rollback or production, often name what the product
  shows. One tick below the held tasks says that nobody here carries them out. See
  [Words that only name a topic](#words-that-only-name-a-topic).

## Source material

The idea is one short line. Real content, such as a CV, a product description or old page copy,
goes in "Source material": up to 20,000 characters, pasted or loaded from a `.txt` or `.md` file.

- Only Claude plans and checks an idea with source material. The Office refuses other models.
- Each planning request includes it, so the consent names it.
- Without source material, the owner chooses both models. The consent names them, and both read
  the brief and the answers.
- Saving the plan writes it to `projects/<id>/material/source.md` on this computer. Git ignores that
  folder. The plan may summarize parts of it, so read the plan before saving. The planner is told to keep
  names and contact details out of the tasks.
- With the workshop on, everyone who works on the project opens it as `reference/material.md`.
  Facts in the delivery must come from it. Reviewers check that. All work and reviews of such a project
  then go to Claude, because only Claude can open the folder.
- Text that looks like a credential is refused. A project without the workshop does not use it
  after planning.

## Agreed decisions

Saving stores the technology, the look direction, the owner's answers and what was left for later on the project.
Every employee and reviewer of that project receives these lines. They are part of an
approval: changing them pauses a mandate like a change of the brief does. The owner can
edit or remove them in the project's edit form.

On the short path the look is a proposal, and the developer may choose a better one. What was left for later is
"not required": the developer adds the small things that help the user. The plan screen shows these
apart. Things about a sign-in, money, people's data or sending something away stay outside, because only the owner may add
them. A plan that is saved on the full path keeps its look and its whole list as binding. The saved lines do not change by
themselves when a project moves to the full path later.

## The path of the work

The Office decides how much process a plan gets, and the plan screen shows the path with its reason.

- Short path: exactly two tasks, one page developer and then one tester, with the workshop available and nothing that
  belongs to the owner's own decisions. The developer also writes the README. Such a plan is not read by a second AI.
  It takes two requests when the first questions are answered, and the button for a check stays on the screen.
- Full path: everything else. The screen says why: more than a page and a tester, guarded words in the tasks, the idea
  or the answers, no workshop, or the owner's own choice. Words that [only name a topic](#words-that-only-name-a-topic) keep a plan on the full path until the owner ticks them.
- The tick "I want every review" moves a short plan to the full path. No tick moves guarded work to the short one.
- The choice is saved as `path: "short"` on the project. It is checked again at every step, so a third task or a guarded
  word brings the full reviews back. Editing the agreed decisions removes it. What happens after saving is in [AUTOPILOT.md](AUTOPILOT.md#the-short-path).

## Words that only name a topic

A page that lists the last deployment of each service does not deploy anything, yet the word "deploy" in
its idea used to hold back every task and keep the second provider out. The owner knows the difference
and the Office does not, so the plan asks once.

- The tick covers the exact words that the screen lists. The Office collects them, and any other word is guarded as before.
- It then stops counting these words in this project: for tasks that come back to the owner, for the number of
  reviewers and for the makers that may work on a task. The estimate and the makers on the screen change at once.
- The name of a service in invented data counts too. A row such as `checkout-api` in an example used to look like payment
  work, so the guide and the tests moved away from the second provider and the finished page waited for the owner. The
  plan now lists such a name beside the words. The tick releases the whole name only: "checkout" alone still counts, and
  so does any other word about payments or sign-in in the same task.
- A name is listed only when it is lower-case words joined by hyphens that end in a kind of service, such as `-api`,
  `-service`, `-worker` or `-db`. An address, a path, a file and a package are not. A service that the
  plan builds is not listed either: one that a title names in any spelling, or one that follows a word such as "build"
  in the idea or the acceptance. This is a guard, not proof, so tick only when the sentence on the screen is true.
- These words can be listed too: deploy and its forms, rollback, infrastructure, CI/CD and production, in English. A word
  with a second meaning stays out: recovery can be a password, an integration can be a payment gateway, and the Arabic
  words also mean publishing and productivity. So do pairs such as "deploy key" and "production data". The rules for sign-in, permissions, privacy, personal data, secrets and money do not change.
- Work of the DevOps, database and security roles still waits for the owner, and so do pipeline, SQL and shell files.
- No automatic choice gives such a task to the shared Instinct bot, also when an employee prefers it. The owner can
  still choose that bot by hand for one task.
- The words are saved with each task of the plan, shown on the project page, and part of the approval of a mandate. A new round
  of planning or a changed brief cancels the decision. A task that is added later does not have it.

## What the planner is told

`apps/api/src/plan-rules.mjs` holds the facts, the prompts and the checks. The facts repeat real
limits of the Office: size of one delivery, which files an employee sees, what the GitHub build
can check, and which work waits for the owner. Update them when one of those limits changes.

The list of tasks that come back to the owner uses the same rules as a mandate. It
looks for words in the brief and the task, so a task that hides personal data behind a vague
title can be missed. When the owner's answers mention a protected subject and no task does,
the reviewer is told and the screen says so.

With a workshop, the planner is also told that one frontend developer owns the whole interface, that a design direction comes first when people will look at the result, and that the owner's wishes about look and motion stay in the tasks. More than one frontend task is reported as a problem. The estimate adds one improvement round and one look review for a page.

## Quick split without AI

This option looks for words in the brief and fills a fixed template. It is a rough start that
sends nothing. It now gives tools and bots to a developer, and gives bookings and stock a service.

## Measure

`node scripts/plan-bench.mjs` scores the quick split on ten synthetic ideas. The expectations
were written before any model was asked. On 2026-12-23 it met 36 of 49. A live run needs
`--plan`, `--review`, `--ideas` and `--yes`, and the owner's approval for its requests. Live
result: not verified. After the first count, three patterns that passed by accident were made
stricter, still before any model was asked.

The score covers roles, a few needed details, tests and size. It does not prove that a
plan is good. Read the saved plans too.

## First plans with real models

On 2026-12-24 one idea, an outage log, was planned with Claude Opus and checked by
Antigravity. It took four requests and about two minutes of waiting. The three questions were
useful, and the reviewer found a missing build script and a delivery that was too large.
Two problems were left: the tester followed only one of four code tasks, and every task
would have waited for the owner because the example named a service "payments". Both led to
the rules above.

The same idea was planned again with the same models and the example service renamed to
"orders". It took three requests. The reviewer approved, the tester followed all three code
tasks and no task was held for the owner. The estimate to build fell from 17 to 10 requests,
partly because the owner chose a smaller first version. The extra correction round was not
needed, so its result with a real model is not verified. Two runs of one idea are not a
measurement.

The second plan was then built under a mandate. All five tasks were accepted with passing builds,
and the finished pages gave the expected totals in a manual try, also after a reload and for an
outage across two months. It took 27 of 30 requests against an estimate of 10. The report page
listed the entry page in "after" without needing it, so each correction of the entry page also
repeated the report and the tests. The planner is now told to leave such links out. The effect
is not verified.

## When a plan cannot be used

The planner gets one repair, and the request names every fault of the plan at once. If the repair
also fails, the screen shows the reason. Criteria may hold 600 characters, because one interface task
carries every wish of the owner.
