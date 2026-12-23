# Comparison round 1: ready, not sent

Prepared 2026-12-23. No request was sent. Each live request needs the owner's
approval of the exact number below.

## Who takes part

| Agent | Model | State |
| --- | --- | --- |
| Claude Code, restricted | sonnet | Ready on the owner's computer |
| Antigravity, plan mode | gemini-4-hydrogen-medium | Ready on the owner's computer |
| FreeHand | Not chosen | Not installed. Needs a sign-in and an isolated machine |

FreeHand is an alpha tool from Microsoft Research. Its
[README](https://github.com/microsoft/FreeHand) says it has no sandbox and runs
commands with the user's permissions without asking. It signs in with a ChatGPT
Plus or Pro plan, or with an API key. Windows support is a preview built from
source. It should run only in a disposable machine or container, never in the
Office folder or on a computer with company data.

## Tasks

The same text goes to each agent. All data is synthetic.

| Task | What it shows | Score |
| --- | --- | --- |
| `code` | Follow an exact specification | 67 automatic cases |
| `page` | Build a working Arabic page | 13 automatic browser checks |
| `review` | Find real defects without false alarms | 5 planted defects, false alarms listed |

Two agents and three tasks make **6 requests**: 3 for Claude and 3 for
Antigravity. FreeHand would add 3 tasks later. As it works in steps, each task
can use many model calls.

## Rules

1. One attempt for each agent and task. A failure counts and is not repeated.
2. Read each reply before running it. Run code only in a disposable environment.
3. Record score, time and failures. Subscription use is not visible, so cost is unknown.
4. One sample is a first impression. Repeat before changing which provider gets which work.
5. The models differ, so the result compares each complete setup, not only the tool.

## Commands

Show every prompt without sending: `node scripts/compare-agents.mjs`

Send one approved request: `node scripts/compare-agents.mjs --send claude review`

Replies stay in `.local/compare-agents-v1`, which Git ignores. Score a review with
`node scripts/compare-agents.mjs --grade-review claude`. The `code` task uses the
cases in [the harness comparison](HARNESS-BENCH.md). The browser checks for `page`
run outside this repository.
