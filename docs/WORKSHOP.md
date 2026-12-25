# Workshop

Status: tested with stand-ins and a real browser. The effect on real projects is not verified.

## Why

A text-only task gives one reply of about 3500 characters. Nobody sees the page, and one interface is cut into small tasks. The result works, but it looks weak. A single chat with a strong model did better.

## How one task runs

1. Claude Code opens in `projects/<project>/workshop/<task>-<id>/` with file tools only.
2. It writes the whole part: pages, styles, motion and content, or a complete service.
3. The Office collects the files and applies the usual checks: allowed types, sizes, safe names and private memory.
4. The Office opens each page in Chrome or Edge and takes pictures on desktop (1440 wide) and phone (390 wide), with two early pictures of the motion. It also reports missing files, script errors, sideways scrolling and blocked addresses. It measures small points too: a missing title, description, favicon or link preview, text under 11 pixels, controls that are hard to touch and pale text.
5. The Office then uses the page as a visitor does. See [the next section](#the-office-tries-the-page).
6. The same employee sees the pictures and the report, judges the page first as the person who will use it and then by its look, and improves the files. One task uses at most 3 requests. A correction changes only what its findings name, and gets another round only when the Office finds a fault.
7. Reviewers read the same folder without writing, and start from what the Office saw. The designer judges how a page looks. Sonnet usually builds and Opus judges the look when the owner allowed it. A named defect sends the page back.
8. Tests, build, GitHub and the owner's decisions work as before.

When a later round fails, the last good version is kept.

Every employee also receives the craft of its job, up to 1600 characters from `office/skills/*/CRAFT.md`. The maker uses it to work
better inside the task, and the reviewer to find real faults, never to ask for optional points. It stays out of a request that has no room
left for it. The texts are written for this company. Public skill collections of Anthropic and Expo were read for ideas, and nothing was copied.

## The Office tries the page

This happens before any review, on both screens. It uses no AI request and usually ends within a minute or two.

| The Office | It reports |
| --- | --- |
| Presses every button, link, menu and tab, also the ones that appear after a press | Nothing happens, something lies over it, an error, a broken value such as NaN, a page that becomes too wide or stops answering |
| Fills the fields with usual, empty, zero, negative, very large and very long values | The same faults |
| Moves with the keyboard only | A control that the keyboard cannot reach, use or leave |
| Switches movement off | Words that then never appear |
| Opens the file without a server | Scripts and files that do not load |
| Starts a game and stays in it for about ten seconds. On a computer it holds the Up arrow and turns to both sides. On a phone it only watches | An error or a stop during the play. The maker and the reviewers get three pictures of the play on each screen |
| Runs the checks that the tester wrote for this page | Each check that fails, and what the page showed instead |

- The maker gets the faults in the next round of the same task. A doubt is not reported, because a round is paid for.
- The reviewers and the tester get what is still open as facts.
- The decision card starts with the open points in the owner's language. It also says what was tried and what still needs the owner's eye.
- When the tester's checks arrive, the Office runs them at once. A failed check means that the page or the check is wrong, so the tester looks once more with the result. This second look is one request of the mandate, inside its limit. What still fails goes back to the developer before a review or an upload. The reviewer also reads every check that the tester changed or removed and that the page does not pass.
- Movement is switched on for the pictures and the trial, even when this computer asks for less of it.
- When a part of the trial breaks off, the reviewer and the card say that only a part of the page was tried. A line whose words look like a credential keeps its place and loses its words.

A page counts as a game when it draws on a canvas, uses the arrow keys and its code speaks of a game or a score. The canvas must cover more than a third of the screen after the start. Nobody measures whether it is fun, fair or smooth: that needs the owner's hands.

It does not judge the look or the wording. It does not drag, draw, choose files, follow a story over several pages or use another browser. It presses at most 60 controls on each screen, and the card says how many were left. The planted faults that it must find are in `tests/fixtures/visitor/faults.html`. A sound page beside it must stay without a report.

## Who decides the look

For a site of a few pages or a small tool, the developer decides the look and builds it in one task. The owner sees the finished page before it is accepted, even when the build passed.

The designer makes a separate visible direction only when the owner asks to approve the look first, or when several products or many screens share it. The interface is then built after the owner accepts it. In the first real portfolio trial, this separate step used more requests than the site itself.

## Work you like

Settings has a shelf of up to 12 examples of finished work, 24 MB in total: pictures, the folder of a site, or a delivery of the Office. The Office keeps only pictures, on this computer.

1. While planning, the orchestrator picks up to two examples that fit the idea. This uses no extra request. The owner sees the choice with the plan and can change it.
2. The makers and the design reviewer see the pictures. They set the level of quality. The new page needs its own idea, layout, colours, type and memorable moment.
3. The design reviewer asks for changes when the page is clearly weaker than the example, or repeats it.

The name and the note go to the planner. The pictures go to Claude in the workshop only. An example that the owner deletes is no longer used. Projects that already exist do not get examples.

## Earlier versions

Every version of a delivery stays on this computer. While a delivery waits for the owner, its decision card lists up to five earlier versions with their pictures and a preview. The owner can go back to one. This uses no request, and the version that was current stays in the list.

- A version that a reviewer rejected is not offered. The same applies when an earlier task has changed since it was made.
- The reviews of a version come back with it. A version saved before this was recorded needs a new review, because the Office does not know who reviewed it or which inputs it used.
- If that new review asks for changes, the Office asks the owner and does not change the version by itself.
- An earlier upload or upload approval does not come back. The Office asks again.

## Phone apps

The mobile developer makes an app for Android and iPhone as ordinary pages, so the Office can open, use, photograph and test it like any
other page. `phone-app.json` names the app, its icon and its first page. The Office adds two files that nobody edits, from `office/phone`:

- `phone/phone.js` sends requests from the phone itself, which needs no change on the server, and keeps sign-in data in the Keychain of the
  iPhone or the Keystore of Android. It refuses an address without https. When a change may have been saved although no answer came, it
  says so, because sending it again could create the same record twice.
- `phone/practice-boards.js` is a practice Azure DevOps Server 2022 inside the page: a form with custom fields, a rule that only the server
  knows, a person without permission, a refused sign-in and a lost answer. Everything in it is invented. It follows the public description
  of the REST interface and was not compared with a real server.

The build on GitHub puts [Capacitor](https://capacitorjs.com) around the same files and offers `android-trial.apk` for download. It is signed
for trials only. The iPhone build is started by hand, because a Mac on GitHub costs more, and it opens only in the simulator. An app for a real
iPhone needs an Apple developer account. Its log is off and it stays out of phone backups, because requests carry sign-in data.

## Safety

- Claude writes only inside the task folder. It runs no commands and has no internet access.
- Before each request in the workshop the Office checks the installed program: a local stand-in asks it to read, write and search outside its folder, also in a second message. If it does, the workshop stops. The answer is remembered until the program changes. This check uses no request.
- The Office uses an empty browser profile. Every address other than the delivered page is refused, and so are downloads. A page that is opened from disk cannot reach another program on this computer.
- One session stays open for the rounds of a step, so the maker still knows the task, its files and its reasons. The tester's second look works the same way. Every message in it counts as one request of the approved limit. Stop ends the session, and it also ends with the step. Claude Code is told not to save it. When the first session of a new build ends early but left files, a new session gets the whole task and finishes them. After any other failure the step keeps its last complete version or stops.
- Files reach a delivery only after the Office checks them.

## Limits

- No phone app was started on a real phone yet. The wrapping was tried on Linux, the two native builds were not.
- Chrome or Edge must be installed.
- Pages that need a build step, such as React with Vite, cannot be photographed or tried here. Their build still runs on GitHub.
- An upload does not remove files that a later revision dropped.
- The effect of examples and shorter plans on a real project is not verified yet.
- The workshop uses more of the plan than a text task. The amount depends on the work and is not known in advance.
- `office/fonts` holds 16 open fonts, 8 of them with Arabic. Licences are in `office/fonts/licenses`. Rebuild them with `scripts/font-shelf.mjs`.
