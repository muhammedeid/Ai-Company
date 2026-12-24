# Workshop

Status: tested with stand-ins and a real browser. The effect on real projects is not verified.

## Why

A text-only task gives one reply of about 3500 characters. Nobody sees the page, and one interface is cut into small tasks. The result works, but it looks weak. A single chat with a strong model did better.

## How one task runs

1. Claude Code opens in `projects/<project>/workshop/<task>-<id>/` with file tools only.
2. It writes the whole part: pages, styles, motion and content, or a complete service.
3. The Office collects the files and applies the usual checks: allowed types, sizes, safe names and private memory.
4. The Office opens each page in Chrome or Edge and takes pictures on desktop (1440 wide) and phone (390 wide), with two early pictures of the motion. It also reports missing files, script errors, sideways scrolling and blocked addresses.
5. The same employee sees the pictures and the report, then improves the files. One task uses at most 3 requests.
6. Reviewers read the same folder without writing. The designer judges how a page looks.
7. Tests, build, GitHub and the owner's decisions work as before.

When a later round fails, the last good version is kept.

## Design direction

When people will look at the result, the designer first makes a visible page with the colours, type and motion. The owner sees it and accepts it or asks for a change. The interface is built only after that.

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
- The workshop uses more of the plan than a text task. The amount depends on the work and is not known in advance.
- `office/fonts` holds 16 open fonts, 8 of them with Arabic. Licences are in `office/fonts/licenses`. Rebuild them with `scripts/font-shelf.mjs`.
