# Roadmap

Written on 2026-12-24 for branch `Devopus5.6`. This file sets the order of work and the reason for it. The board holds the live status, and [the review log](OFFICE-REVIEW.md) records what is finished. The release gates in [the delivery plan](MASTER_PLAN.md) still apply.

## The idea

The owner sends an idea in plain words and gets back a finished result that a senior team would sign. The strongest model decides the direction and the plan. The model that fits the job builds it. A model that did not build it checks it. The Office tries it out, then puts it in the owner's own repository with the evidence. The owner decides direction, money and release, and needs no expertise in the technology.

It is for someone who is strong in one field and needs finished work in the others.

## What it has to beat

The rival is one chat with a strong model. That chat made a good page from one request in about six minutes. The Office earns its place only with things that a chat does not give:

| The owner gets | One chat | The Office today | Still missing |
| --- | --- | --- | --- |
| A check by a model that did not do the work | No | Yes, and it starts from what the Office saw when it used the page | The effect on a live project |
| Proof that it works | The owner finds out alone | Uses each page on two screens, runs the tester's checks, builds it on GitHub, and says what is open in plain words | The effect on a live project |
| The right model for each job | The owner guesses | Built | Proof that the result is better |
| Work that is larger than one conversation | Starts to forget | Tasks, decisions, lessons and versions are kept | Larger projects in parts that already work |
| A release | Copy and paste | Private repository, build, preview | Pipeline, run guide and way back as part of the delivery |

## Where it stands

Read from the decision logs of six finished live projects, 24 tasks in total:

| Measure | Result |
| --- | --- |
| AI requests, planning not included | 131, about 5.5 for each task |
| Tasks accepted without a correction | 12 of 24 |
| Corrections | 33. A colleague asked for 14, the owner for 8, the build for 1. The other 10 repeated work because an earlier task had changed. |
| Working time | 227 minutes: 86 for first versions, 108 for corrections, 20 for reviews, 12 for builds |
| Waiting for the owner | 920 minutes. Part of it was the preparation of live sessions. |
| Against one chat | Compared twice on the same idea before 2026-12-25. The owner called both results good and chose neither. The two later blind choices are under phases 3 and 4: one for each side. |

What this says:

1. **Correcting takes longer than creating.** A fault that the Office finds by itself, before a review, is the cheapest one.
2. **Small work pays for a large process.** The planner is told to use 3 to 12 tasks, so one page never gets a short path.
3. **Decisions wait for the owner.** They have to be few, clear and easy to reach.
4. **Nothing shows yet that several models beat one.** The whole idea depends on that answer.

Repeated work looks worse than it is. Six of the ten could be traced. Four were a tester or a reviewer checking again after a fix, which is needed. Two were a page written again because another page changed, and later planning rules already prevent that.

## Order of work

A phase starts when the one before it is finished. Every item names its evidence.

### Phase 1. Nothing the owner says or pays for is lost

No AI requests. These are known faults. All rows are finished since 2026-12-24. Tasks T047 and T058 to T061 on the board hold the evidence.

| Item | Done when |
| --- | --- |
| A change that the owner asks for after a failed build is carried out, also when the build used all its attempts | A test fails without the fix. The change runs before anything else. |
| An answer given while another project runs is kept, or the screen says why it cannot be | No click ends in an unexplained error, in both languages |
| "Your answer is saved" goes away when the answer was used, and says what happens when the team is paused | Seen on the screen in each state |
| A task whose board and delivery record disagree after a crash repairs itself (T047) | A test stops the save at each point and the task continues |
| The paths that no test covers yet: a manual correction with a note, a note during a run, an older site that gets the preview setting | Tests exist and pass |
| The whole test suite runs on Windows and Linux for this branch | A passing run on this branch. The first one found real faults on Windows. After the corrections it passed on both systems at commit `caba7e5`. |

The tests also found three faults that nobody had reported. After a sudden stop, every upload and build check failed and the Office blamed GitHub. A second change for the same version replaced the first one. A return to an earlier version could be refused and still happen later.

### Phase 2. The Office tries the work before anyone judges it

The faults go to the maker in a round that is already paid for. Only a check that fails costs one more look by the tester, inside the agreed limit. All rows are finished since 2026-12-24, each with a test. Tasks T062, T063 and T065 on the board hold the evidence. The effect on a live project is measured in phase 3.

| Item | Done when |
| --- | --- |
| Use the page like a visitor: every button, link, menu, tab and field, on desktop and phone, with mouse and keyboard | A page with planted faults is reported exactly, and a good page gets no false report |
| Open it from disk as well as from a server | A page that works only on a server is reported |
| Run the tester's checks on this computer before an upload or a review | A failing check returns to the maker without an upload |
| The decision card says what was tried, what was not, and what is still open | The owner can decide without opening the code |

### Phase 3. Prove it against one chat

Uses AI requests. The owner approves the exact number first.

The same idea is built twice from the same text: once by the Office, once by one session of the strongest model. The owner sees both without knowing which is which. We record the choice, faults, requests and time. The idea is a page for on-call shift handover: open problems, the last deployment and what needs follow-up. It is from the owner's field, so the owner can judge it, and it uses invented data.

`scripts/blind-pair.mjs` keeps it fair. It gives one session the same text and nothing else, tries both results as a visitor does, and shows them as version 1 and version 2 on a computer and a phone screen. The order is drawn once by chance. The names and the numbers appear after the choice is saved, and the first choice counts. For the second measurement both sides may use up to the same number of requests: after its first answer the single session sees pictures of its own page in the same chat and improves it until it has nothing to change. It does not get the faults that the Office finds, because a chat does not find them. One answer of it may take an hour. The first try on 2026-12-25 was cut at the 25 minutes of an Office step while it still wrote its page, so it counts as one request and was started again.

- The word "deploy" in the idea used to send every task back to the owner and to keep the second provider out. The owner now answers that once with the plan (T068), so the measurement covers the team as it is meant to work.
- Requests and working time cover the whole project: the plan, stopped runs and earlier mandates too. A session that broke off counts as a request, and its half result is not shown.
- The number of faults favours the Office, because its makers already correct their work with the same trial. The window says so. The owner's choice decides.

The rule is written before the result:

| Result | What follows |
| --- | --- |
| The owner picks the Office, and its result has no working fault | Phase 5 next. Phase 4 lowers the cost beside it. |
| The owner cannot choose | The process costs more for the same result. Phase 4 comes first. |
| The owner picks the single session | Small interfaces go to one strong maker by default. The Office keeps the check, the try and the release, and has to win on larger work in phase 5. |

One project is a signal, not proof. It is repeated on a different kind of project before anyone claims that the Office is better.

**Result, 2026-12-25 (T066).** The owner picked the Office without knowing which version it was. The owner gave no reason.

| | The Office | One Opus session |
| --- | --- | --- |
| Picked by the owner | yes | |
| Faults met by the visitor | 0 | 0 |
| Requests | 21, 3 of them for the plan | 1 |
| Working minutes | 16.2 | 6.8 |
| Decisions of the owner during the work | 2 | 0 |

By the rule above, phase 5 is next. What the run also showed:

- The single session delivered more: a log of updates for each problem, notes for the next shift, a list of finished items and a light theme. The Office's page was simpler, with larger numbers.
- The plan gave the guide and the test steps to Google, with a reason. The Office then moved both to Claude, because the plan used `checkout-api` as an example and the word "checkout" counts as payment. The same word brought the page back to the owner. So only Google's look at the plan came from a second company, and the division of work by provider is still not measured (T072).
- The tester reported that some buttons have changing internal names. That stops an automatic check, not a user, but it came to the owner as a defect (T073).
- The page went back twice before it was accepted, and the guide and the report once each. That is 4 of the 18 steps after the plan, and their reviews come on top.

### Phase 4. Fit the process to the job

| Item | Done when |
| --- | --- |
| The name of a service in invented data, such as `checkout-api`, does not count as payment or sign-in once the owner has said so with the plan (T072). Built on 2026-12-25 and tested with stand-ins for the providers, not yet with a live plan | The same plan keeps its division between providers, and real payment and sign-in work still comes back to the owner |
| What only hinders an automatic check is a note to the maker, not a defect for the owner (T073). The rules for makers, testers and reviewers changed on 2026-12-25. How the models follow them is not measured yet | The report of the shift handover page brings no question to the owner |
| A short path for small work: one maker, the Office's own checks, one independent review (T067). Built on 2026-12-25: 5 requests with stand-ins, planning included, and 7 with a correction. The first live project, a racing game, took 10 with one correction, and two of them were reviews of the tester's report that changed nothing in the game. T078 is meant to remove the cause and is tested with stand-ins only | A live one-page idea finishes in at most 8 requests, planning included, with the same checks |
| A fair second measurement: the same small idea and about the same number of requests for the Office and for one strong session. The first run compared 21 requests with 1 | Done on 2026-12-25. The owner picked the single session. The numbers are below this table |
| The maker continues its own session in the next round, instead of reading everything again (T064). Built on 2026-12-25 and tested with stand-ins and with the installed program against a local stand-in server. Not measured with a live model | The second round is measurably shorter on the same work |
| A report that sets the planned maker and reviewer of each task beside the actual one, with the reason, the requests, the corrections and the owner's decisions | The next comparison reads its numbers from this report |
| Two ideas from two providers and a third that judges, only where the look decides and the owner allows it | The chosen idea beats the single one in a blind choice |
| Each employee receives the craft rules of its job with every task, correction and review (T080). Before 2026-12-26 only the name of the role reached the model. Tested with stand-ins only | Fewer corrections per task than before, on the next live project |
| The orchestrator picks the path and says why. Built on 2026-12-25 for the short and the full path | The reason is on the plan before the owner approves it |
| The one maker of small work judges the whole product: the plan proposes the look and lists small extras instead of forbidding them, and each improvement first asks what the user would miss (T079). Built on 2026-12-25 and tested with stand-ins only | The next small page is chosen blindly against one session, or the owner sees no difference |

**Second measurement, 2026-12-25.** The idea was a page that explains cron lines. Both sides had at most 10 requests and the same model made both pages. The owner picked the single session without knowing which one it was. The reason came the day after: both were close, but the single session was easier to use, its parts did not run into each other and it divided the screen well.

| | The Office | One Opus session |
| --- | --- | --- |
| Picked by the owner | | yes |
| Faults met by the visitor | 0 | 1, a button that cannot be pressed on a phone |
| Run times against an independent count, 16 cron lines | 16 right | 16 right |
| Work kept after a reload, no sideways scroll on a phone | yes | yes |
| Requests | 9, 2 of them for the plan | 5, one of them cut off by a time limit of our script |
| Working minutes | 43.6 | 65.3, 25 of them lost in the request that was cut off |

By the rule of phase 3, small interfaces go to one strong maker by default. The Office keeps the check, the trial and the release, and it has to win on larger work in phase 5. The short path already gave the page to one maker of the same model. What the Office told that maker was different in three ways:

- The plan listed "import a crontab file" and "other time zones" as not in this version, and the maker had to leave them out. The single session built both.
- The plan fixed the look, a dark night console, before anyone saw a page. The single session decided its look while it worked, and offers a light and a dark one.
- The Office asked its maker to improve the page as an art director. The single session was asked what is wrong, missing or weak for the person who uses it.

The owner's reason points to the last one. T079 removes all three. The owner also said that the idea of the page was not clear to them, so the next measurement uses an idea from their own work.

### Phase 5. Larger projects

| Item | Done when |
| --- | --- |
| Work in parts: each part can be used, and the checks of earlier parts run again | A project of three parts finishes without breaking an earlier one |
| One file has one owner in a project (T069). Two developers who did not read each other's work could deliver the same file name, and the later upload replaced the first file without a word. A trial against a stand-in for GitHub showed this on 2026-12-24. Finished on 2026-12-25. | The second file goes back to its maker with the name of the other task, before any review or upload |
| The build also runs the project's own lint and type check, and reports packages with known holes, with ready commands for Node, .NET and Python (T070). Built on 2026-12-25 and tried with the real tools on planted faults, not yet in a live project. PHP, Go and Flutter wait until the Office accepts their files in a delivery | A delivery with each of the three faults returns to its maker with the exact lines. Mistakes in JavaScript and TypeScript return before a paid review, the rest after the build |
| Every project repository carries a short `AGENTS.md` with its rules and the commands that its build runs (T071). Built on 2026-12-25 and tried on three sample repositories on disk, not yet on a real upload. | Another tool or person builds the project with that file alone |
| One last review of the whole project before it is called finished. Before, each task was reviewed alone, so nobody checked that the parts agree (T083). Built on 2026-12-26 and tested with stand-ins. Not used in a live project yet | A planted conflict between two accepted parts is found, and goes back to the right maker |
| Three gaps that an outside review of 83dc846 found and that were reproduced here: a later sensitive request kept automatic upload and acceptance, a green build did not prove which check had run, and files were sent before the last question about a stop (T084). Closed on 2026-12-26. The same reviewer then showed that an empty list of checks and other changes in the repository were not bound. Since then only the exact uploaded commit counts by itself (T085), and only its failure starts a correction or an investigation (T086). Tested with a stand-in GitHub, not on a real upload | Each case has a test that runs the owner's real route or the real upload function |
| Interfaces with a build step, such as React with Vite, are tried in the workshop | Their pages are photographed and used like plain pages |
| One product from the owner's own work. Postponed on 2026-12-26, because the server has no HTTPS address yet and the app refuses plain http. The owner chose a phone app for the work items of an Azure DevOps Server, beginning with the Issue form for first line support. The server stays the only owner of the data, the custom fields and the permissions. The Office has the phone builds since 2026-12-26 (T081, T082). The sample was built on GitHub for Android and for the iPhone simulator on 2026-12-26. It was not opened on a phone yet | A support user creates an Issue on a phone under their own account, it appears on the web at once, and a user without the right is refused by the server |
| A release kit in every delivery: pipeline, preview, run guide, health check and way back | The owner, who knows this field best, accepts it without rewriting it |

### Phase 6. Everyday use

| Item | Done when |
| --- | --- |
| Decisions reach the owner's phone | One decision is made from a phone, on a hosting choice that the owner approved |
| Merge into `main` | The owner decides after phase 3, with a passing Windows run |
| Smaller source files, and no unused packages or one-time scripts | `worker.mjs` and `Worker.tsx` are split, and the unused parts are connected or removed |
| The remaining release cards, P25 to P32 | Each card has its evidence |

## Targets

They are checked again after every live project. When a number does not move, the plan changes.

| Measure | Now | Target |
| --- | --- | --- |
| Tasks accepted without a correction | 12 of 24 | 7 of 10 |
| Requests for a small project | 15 to 29, planning not included | At most 8, planning included |
| Working faults still there after the reviewers approved | Two in the last trial. The reviewers had mentioned both and approved. | None |
| Decisions that the owner makes in one project | 3 on average, 7 at most | At most 3 |
| Blind choice against one strong session | No winner twice, then the Office once and the single session once | The Office in 2 of 3 |

## Not now

More providers, more decoration, native phone apps, a link to design tools and video lessons. None of them moves a number above.

## What needs the owner

| When | Decision |
| --- | --- |
| Phase 3 | The number of requests, then the blind choice |
| Phase 4 | Whether small work takes the short path by default |
| Phase 6 | Where the Office is hosted, and the merge |

Everything else is decided by the coordinator and recorded on the board.
