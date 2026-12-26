# Project mandate

Status: approved by the owner on 2026-12-23. Stage 1 is built. The first live project
ran on 2026-12-23: four tasks, eight requests, one owner decision. It finished with a
page that scrolled sideways on a phone and a test report that listed the problem. The
defect loop and the page preview below were added because of that run. Both have since
worked in a live project with real providers.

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
| Upload reviewed code to the project's private repository | Only if the owner chose automatic upload | Chooses automatic, ask each time or none |
| Merge, publish, deploy, delete, spend, new access, any other push | Never | Decides each one |
| Final result | Presents it with evidence | Accepts it |

## How one project runs

1. The owner writes the idea. The orchestrator asks at most three questions in
   plain language, each with a recommended answer. [Smart planning](PLANNING.md) does this.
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
- An independent reviewer approves, from another model than the author when one is
  allowed. [Round 1](COMPARISON-P5.md) supports using both providers.
- A reviewer lists real faults as `DEFECT:` lines. An approval with such a line sends the work
  back while corrections are left. After that the owner sees the open remarks.
- The task is not in a category reserved for the owner. The same words count in code, documents and
  reports, so a guide to sign-in or a test of the salaries page waits like the code does. The list holds
  more than one form of a word, in Arabic and English, such as signing in, admins, a password or a new
  account. Ordinary sentences that only look like one do not wait: a change that is logged in the list,
  a minus sign in red, the change log in the page, a list with the author of each note, or the expiry
  date of a product. The word author, and an expiry date without the name of a product, are free only in
  a sentence that shows or sorts things and has no other words. A person, a right or a limit such as
  "only" in it keeps it waiting. A test or review report does not wait for naming any author, an admin
  screen or an expiry date, or for the words role and session in its acceptance, because a report on any
  page can use them.
- Tests that cover the work report no open defect.
- Revisions stay within the existing limit. A repeated failure changes the
  approach once, then goes to the owner.

## One last review of the whole project

Each task is reviewed alone, so two parts can both be good and still not fit. When everything is made and reviewed, and as a rule before the owner is
asked about finished work, one reviewer opens the files of all tasks together. Opus does it when the owner allowed Opus. It looks only for
places where the parts disagree with each other, with the agreed decisions or with the idea.

- It runs only in a workshop, and only when two parts exist that did not read each other, one of them code. A single page, or a page and the
  guide written from it, does not pay for it. It costs one request.
- A conflict goes back to the one maker that has to change something, with the other part beside it. Accepted work goes back too, unless the
  owner accepted it or something built on it. This happens once by itself, and only when enough requests are left for the
  correction and its reviews. What is still open after it comes to the owner.
- Every later change of a part is read together with the other parts again, whoever asked for it. That costs one request each time.
- A review that fails twice, or work that the owner accepts at an empty limit, does not hold the project. The log and the end of the project
  then say that nobody read the whole project together.
- It reads files and runs nothing. A conflict that only running code shows is not found here.

## Stages

1. **Decide and continue. Built.** Mandate, loop, decision log and one list of
   important decisions.
2. **Prove it works. Partly built.** Builds run on GitHub Actions. With GitHub connected,
   reviewed code is uploaded to the project's private repository, automatically or
   after the owner approves each revision. The orchestrator watches the build, sends a
   compile or page failure back to its author and accepts code after a pass for the exact
   files. Code without a passed build waits for the owner. On 2026-12-23 a first live
   project ran this way: private repository created, build passed on the first upload
   and code accepted. Returning a failed build to its author, and approving each upload,
   were tested only with a stand-in GitHub. The acceptance checks below were added after a second live
   project, because its builds only opened the page. They are tested with stand-in replies.
   In a third live project a tester wrote seven checks, but the run stopped before they ran:
   the tester repaired the code itself, which its role may not do. The report rules below fix that.
   With them the same project finished on 2026-12-23 after 24 of 30 requests: test defects went back
   to the developer twice, four builds passed, and the last one ran six acceptance checks in the
   real build. The owner made one decision, to accept a small defect. A real acceptance check that
   fails has not been seen yet. That path is tested only with stand-in replies.
3. **Learn. Built, tested with stand-in replies only.** The planner names a maker for each task
   with a reason. The Office keeps a record of real results per provider, and both read it.
   Better quality is not proven yet. It needs a new project to measure.

## Who makes what

| Work | Usual maker |
|---|---|
| Idea, plan, look direction, architecture, security | Claude Opus |
| Building interfaces and services | Claude Sonnet |
| Work the plan marks as hard, or a request that failed twice | Claude Opus |
| Documents, test steps and a second idea for the look | Antigravity (Google) |
| Review | Another model than the maker |
| Private data, security, money or attached material, under a mandate | Claude only |

- The plan can choose another maker for a task. The owner sees the maker and the reason
  before saving, and can change the route.
- `apps/api/src/staffing.mjs` holds the limits that a plan cannot cross. Antigravity writes text
  only: it never builds in the workshop, decides direction or gets private work.
- Without the owner's permission for Opus or Antigravity, or when Antigravity does not
  answer, Sonnet does the work. The decision log gives the reason.
- The maker keeps its own correction. After a rejected correction Opus takes over.
- In a workshop only Claude can open the folder and the pictures. Opus reviews what Sonnet
  made, and the reverse. This is another model, not another company.
- Antigravity writes documents about a workshop delivery from its files as text, without styles
  and drawings. A delivery that is too long for it goes to Sonnet.
- One check decides whether mandate work may go to Antigravity, for drafts, corrections and
  reviews. It reads the job, the titles and acceptance of the task and its inputs, the brief,
  agreed decisions, memory, change notes and recent messages. In finished files it looks only for a plain mark such
  as "confidential", because ordinary code also says "login". It works on words, so a private
  subject behind a vague title or inside a file can be missed.
- Planning is separate. The owner picks and approves both models there, and Antigravity is the
  suggested reviewer. Pick Claude when the idea itself is private.
- The owner's own model writes ordinary documents only, never work that this check holds back.

The record covers the last 30 days on this computer: accepted tasks, accepted the first time,
returns, defects, usual time, and what each reviewer caught or missed. It holds numbers only and
is shown under Settings, AI providers. Antigravity gets no documents after four tasks with less
than half accepted the first time. It gets no reviews after five that caught nothing while at
least two faults were found later. It gets that work again when these results are older than 30 days.

## Work at the same time

- Under a mandate the Office runs up to `maxConcurrentTasks` pieces of work together, now two.
  Two tasks run together only when neither reads the work of the other, directly or through a
  third task. Reviewers of one delivery also answer at the same time, so each gives its own opinion.
- Every waiting piece of work keeps one request of the mandate. An extra workshop round never
  takes it.
- A failure stops only its own task. The other one finishes and is saved. The next steps start
  when both have ended.
- One file has one owner. Every developer hears before the work which other tasks deliver code and
  which paths exist. The names are compared again when a delivery is saved. The developer who comes
  second gets the work back with the name of the other task, before any review or upload, and may
  rename or drop the file, and move the rest of the program with it. This counts as a correction,
  inside `maxRetries`. After that the owner of a mandate asks for a change. A task that directly
  follows another one has read its files, so as text it may hand over a newer version of them. In a
  workshop it uses the file as it is. Deliveries that shared a path before 2026-12-25 are not
  changed: each one keeps its path until someone renames it.
- The mandate screen lists everyone who is working. An ordinary run without a mandate still
  does one thing at a time.
- One long task alone does not get faster. The gain depends on how many tasks are independent.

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
  text that Claude wrote, unless its record is weak. Risky work stays on Claude.
- A test or evidence task that covers a developer's work returns its defects as a list,
  not only as text. A defect is something that breaks a criterion or that a user would notice.
  What only hinders an automatic check, such as a random id on a button, is no defect: the report
  names the criterion that stayed unchecked, and makers are told to count the ids of a list.
  Open defects go back to the developer, then the work is reviewed
  and tested again. Each round uses about four requests.
- The review of a test report judges the report. A correct listed defect is a reason to
  approve it, because the defect then reaches the developer. A tester never repairs the
  code. Code that comes back next to a report is not kept, and the report's summary says so.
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
- The owner can ask for a change to unaccepted work at any time, also while the team is paused
  or before a review. The project page lists that work under "Not accepted yet". The change comes
  first when the team continues, also when the build of that version failed for any reason.
- An answer of the owner waits only while a request of the same project is running. It is kept and
  then used, even if the team is paused, another project is working or the Office was closed in
  between. A change that arrives while a new version is being written applies to that version, and
  nobody reviews it before the change is made. Two changes for one version are both kept. When the
  Office cannot take an answer, the reason appears beside the button and the text stays.
- An Office that stopped suddenly puts its own records right when the project is opened. Finished
  work is kept and not paid for again. A request that was cut off is repeated only when the owner says so.
- What the owner asks for in a change goes to every later review and correction of that task,
  and to the later tasks and testers that read it, up to the last four changes of each task. Where it
  conflicts with the older criteria or a colleague's finding, the owner's latest change wins.
  A reviewer still reports a change that exposes private data, weakens access or touches
  payments. Each version keeps its own list, so going back to one brings the right list back.
- A developer's delivery counts as code even when it contains only Markdown.

## Code on GitHub

The owner connects the account once in Settings and picks a default: automatic, or ask
before each upload. Each mandate repeats the choice and the repository name, and the owner
can change both while it is valid. Nothing is uploaded before that.

- `apps/api/src/github.mjs` stores only the mode and account name. The sign-in stays in the
  GitHub CLI on the Office host.
- `scripts/delivery-publish.mjs` creates a private repository if the name is free. It
  refuses a public or archived repository, another account, a repository that holds other
  work, and a file that was edited on GitHub after the last upload.
- When GitHub does not answer, the same upload runs once more. A second failure waits for the owner.
- An upload is one ordinary commit on the default branch. It never forces, merges, deletes,
  deploys or opens a pull request.
- Each upload includes the build check from `scripts/delivery-gate`. It builds and tests npm
  and .NET projects, checks that Python and plain JavaScript parse, and opens HTML pages in
  Chrome at 390px and 1280px. A pass does not prove behaviour that has no check. The check
  trusts a package's own build script to compile its TypeScript, JSX, Vue and Sass files.
- It also looks for [mistakes, wrong types and unsafe packages](DELIVERY-CI.md#what-the-standard-check-looks-for).
- The check fails when a delivered code file is not reached by any of these. A delivery with
  other code, such as SQL or shell scripts, is not uploaded automatically and waits for the owner.
- The Office asks for the approval again before every single write on GitHub, and the first one comes before any file is sent. A stop
  before that point sends nothing. A stop after it leaves the branch as it was, and the log says that files may already be in the
  private repository without showing on any branch. When the answer of GitHub was lost before the stop, it says that nobody knows yet. A commit that is already pushed stays there.
- A build is proof only for the exact commit that the Office sent. The list of acceptance checks is part of it, also when it is empty.
  When somebody changes the workflow, that list or a check in `ci/`, or adds a file beside them, the build is not read as evidence at all.
- After any other change on GitHub, even a note, a green build is shown and the owner decides. The Office never sends the same files again
  to turn it into proof. An upload over such a change ends with the owner too. When they accept the build, the work continues from that commit.
- A failed build starts work by itself only when it is proof in the same way. Otherwise its diagnosis is kept and nothing follows from it:
  no correction, no investigation task and no request. The owner can ask for a change or open the investigation, which covers that one task.
  The same holds for results without a saved commit. An investigation that such a failure opened earlier waits until the owner starts it or
  closes it as not needed. They can also ask for one more build of the same files, which uses no AI request.
  A build of a repository that somebody fills by hand, with its own check, is shown to the owner and never accepted by itself.
  Checking such a build by hand, with `ci-sync` or the button on the delivery, may still open an investigation on the board. It uses no AI
  request, and a mandate asks before it works on that task.
- The build runs before the paid tests of the same code, because it uses no AI request.
- Security, access, payment and private data work is uploaded only after the owner approves
  that exact revision, even in automatic mode. This is recognised by words in the task, such as
  login, roles, salaries or payments, so a vague title can be missed. Review the task list first.
  In Arabic the word دخول is enough by itself. It does not count for goods or cars that arrive, a season that begins, or a ticket.
  Arabic is read without vowel marks and stretched letters. PIN and OTP count where they let somebody in, and logging out counts too.
  The same words in a later request of the owner count too. No list is complete, so a change request has a box
  "ده شغل حساس": the Office then neither uploads nor accepts that work without the owner, whatever the words are. Code that is built on a
  document with this mark waits as well, and so does code that a report with this mark sends back. The work then stays held through every later version.
  Words about running systems count too, unless the owner said with the plan that the product
  [only shows them](PLANNING.md#words-that-only-name-a-topic).
- Builds in a private repository use the account's GitHub Actions minutes.

## The short path

A single page used to cost up to 18 requests after the plan, and 10 of them were reviews. Small work, as
[the plan](PLANNING.md#the-path-of-the-work) defines it, now takes about 3, and 2 more for a correction.

1. One developer builds the page in the workshop, sees its pictures and improves it: two requests, or three when the
   Office still finds a fault. The Office tries the page itself without a request.
2. One tester, from another model than the page when one is allowed, reads every file, compares the page with the idea,
   and writes the report, the defects and the browser checks. This report is the independent review. It is saved as the
   approval of the exact version that it read, and nobody reviews the report again.
3. A defect goes back to the developer once. If the next report still lists one, the owner decides.
4. The owner sees the page, as always. It is not uploaded or offered for acceptance before a report about exactly this
   version is clean, or the owner has accepted the defects that the report lists.

- A changed page loses the approval and needs a new report. If an approval is lost, a review is asked for again.
- A check that the tester changed or left out, and that the page does not pass, goes to a code reviewer first. Until that
  one agrees, the report approves nothing. The reviewer asks for changes only about those checks, a fault that
  the report leaves out, or a listed defect that the files do not support. Other points are named beside the approval.
- You can accept a report without defects over the remark of its reviewer while the team is stopped. This costs no request, and the
  record keeps the remark and your decision. A request that you wrote yourself is never passed over.
- What a reviewer asked for still reaches the tester when the page changed in the meantime.
- The report and each new version of it come from another model than the page. The maker's own model writes it only when
  the owner allows no other, or when the other one cannot work now, has just spoiled this step or has a poor record.
- A page that was made without the workshop gets the usual reviewers, and so does a delivery with an extra review.
- The owner's local model does not write this one report.
- A later request of the owner about guarded work, such as a sign-in, brings the full reviews back.
- When the mandate stops or ends, a page that is already approved can still be accepted, and defects that wait for the
  owner's answer stay on the screen. Any other page gets the usual reviews until a new mandate starts.
- The usual case is 3 requests after the plan. A third round, a tester's second look at a failed check, a changed check
  and a correction each add one or two. The mandate form proposes a limit of 10, and nothing passes the limit.
- Measured on one live project, the racing game of 2026-12-25: 10 requests with planning and one correction, about 39
  minutes of work, of which 25 were the first version. Two of the requests were reviews of the report that changed
  nothing in the page, which led to the rules above. They are tested with stand-ins only.

## Acceptance checks

When a project has an HTML page, the tester's report also holds up to 12 checks: type a value,
click, and what the page must show or must not show. For example: type 99.9 and expect 43.2.
The Office runs them in Chrome or Edge on this computer as soon as the tester has written them,
and again each time the page changes. With GitHub connected, the build runs them too, on every
reviewed revision. A result from GitHub counts more than one from this computer.

- The tester writes them from the acceptance criteria. An independent reviewer reads them, except on [the short path](#the-short-path),
  before they run and asks for changes when a measurable criterion has no check.
- They are data with four fixed actions and ids from the delivered page, not code. The Office
  drops a check that names an unknown page or id. `apps/api/src/acceptance.mjs` holds the rules.
- When one fails on this computer, the tester looks once more, because either the page or the
  check is wrong. What still fails returns to the developer before anything is reviewed or uploaded.
- A check that the tester changes or removes, in the same report or a later one, still runs. The
  reviewer reads each one that the page does not pass, until the reviewers have approved the change.
  So a check cannot be bent to a wrong page.
- A result belongs to one version of the page and of the code beside it. When a check gives no
  result, the reviewer and the card say so. It never counts as passed.
- On GitHub they run after the tester's report is approved, as a second upload of the same files
  with `ci/acceptance.json`. A new revision is opened first, then tested again.
- Code is accepted only after they pass. A failed check goes back to the developer in the
  tester's words. The build log only names its number. After two revisions the owner decides,
  and can also say that the check itself is wrong, which returns it to the tester.
- A revised report cannot return without its checks, unless the owner sent the checks back.
- A step waits up to two seconds for its button or field, because a press may open it a moment later.
- Running them uses no AI request. The tester's second look, a correction and its reviews do.
- Numbers match as whole values, so 43.2 is not found in 43.25. Arabic and English digits are equal.
- When the owner approves each upload, one approval covers a revision and its exact checks.
- If recorded checks could not run on a revision, for example because the owner accepted an open
  defect, the code waits for the owner. The card lists the checks that did not run.
- They do not judge looks or cover a project that needs a server or a build step. If the
  tester lists none, the task card says that the build only opened the page.
- The Office also uses the page by itself, without waiting for a tester. See
  [the workshop](WORKSHOP.md#the-office-tries-the-page).

## Workshop

With the workshop on, designers and developers write real files and see pictures of the page before they deliver. The owner approves the design direction first. See [WORKSHOP.md](WORKSHOP.md).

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
reviewed it. A project without a linked repository has no build. The build check opens the
same page by itself, so this preview is for the owner's own look.

## Putting a site online

When an upload is a plain site (an `index.html` at the top and no build step), the repository also gets `wrangler.jsonc` and `.assetsignore`. They make it ready for Cloudflare Workers. `.assetsignore` names every file that visitors may load. Markdown, text notes, folders for docs and tests, checks and workflow files are not on it and answer 404. A project that has its own `wrangler.json` or `wrangler.toml` gets neither file. The Office never deploys: the owner connects the repository in the Cloudflare dashboard, with no build command and `npx wrangler deploy` as the deploy command. The Worker name there must match `name` in `wrangler.jsonc`.

Changes that the owner makes to these two files on GitHub are kept by later uploads. If the owner changes `.assetsignore`, new files must be added to it by hand.

Cloudflare builds a preview of every branch other than the main one with `npx wrangler preview`. That command stops when `wrangler.jsonc` has no `previews` block, so the Office writes an empty one. A repository from before 2026-12-24 gets it with its next upload if it is still a plain site and the owner did not change the file. Otherwise add `"previews": {}` by hand.

Verified on 2026-12-24 with Wrangler 4.177.0: a dry run, its local server, and one real deployment from the main branch by the owner. Two branch previews then built on Cloudflare with the new block. The pages themselves were not opened by us.
