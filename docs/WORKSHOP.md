# Workshop

Status: tested with stand-ins and a real browser. The effect on real projects is not verified.

## Why

A text-only task gives one reply of about 3500 characters. Nobody sees the page, and one interface is cut into small tasks. The result works, but it looks weak. A single chat with a strong model did better.

## How one task runs

1. Claude Code opens in `projects/<project>/workshop/<task>-<id>/` with file tools only.
2. It writes the whole part: pages, styles, motion and content, or a complete service.
3. The Office collects the files and applies the usual checks: allowed types, sizes, safe names and private memory.
4. The Office opens each page in Chrome or Edge and takes pictures on desktop (1440 wide) and phone (390 wide), with two early pictures of the motion. It also reports missing files, script errors, sideways scrolling and blocked addresses. It measures small points too: a missing title, description, favicon or link preview, text under 11 pixels, controls that are hard to touch and pale text.
5. The same employee sees the pictures and the report, then improves the files. One task uses at most 3 requests. A correction changes only what its findings name, and gets another round only when the Office finds a fault.
6. Reviewers read the same folder without writing. The designer judges how a page looks. Sonnet usually builds and Opus judges the look when the owner allowed it. A named defect sends the page back.
7. Tests, build, GitHub and the owner's decisions work as before.

When a later round fails, the last good version is kept.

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

## Safety

- Claude writes only inside the task folder. It runs no commands and has no internet access.
- Before each writing session the Office checks the installed program: a local stand-in asks it to read, write and search outside its folder. If it does, the workshop stops. The answer is remembered until the program changes. This check uses no request.
- The camera uses an empty browser profile. Every address other than its own page is refused.
- Every session counts against the approved limit, and Stop ends it.
- Files reach a delivery only after the Office checks them.

## Limits

- Chrome or Edge must be installed.
- Pages that need a build step, such as React with Vite, cannot be photographed here. Their build still runs on GitHub.
- An upload does not remove files that a later revision dropped.
- The effect of examples and shorter plans on a real project is not verified yet.
- The workshop uses more of the plan than a text task. The amount depends on the work and is not known in advance.
- `office/fonts` holds 16 open fonts, 8 of them with Arabic. Licences are in `office/fonts/licenses`. Rebuild them with `scripts/font-shelf.mjs`.
