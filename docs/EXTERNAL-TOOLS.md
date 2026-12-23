# External tools: what was decided

Updated 2026-12-23. The owner sent these links to another assistant. That chat is
not stored in this repository, so only decisions written in project files count
as decided. The other rows are proposals and wait for the owner.

| Tool | Status | Answer | Reason |
| --- | --- | --- | --- |
| LangGraph | Decided, P7 | Do not add | The pilot gave no gain and used about twice the memory. See [the decision](WORKFLOW-ENGINE.md). |
| LangChain | Proposal | Do not add | The Office talks to three known providers. A general model layer adds weight without a need. |
| CrewAI | Proposal | Do not add | It offers role based crews in Python. The Office already has roles, handoffs, approvals and limits in Node. |
| TestSprite | Proposal | Wait for a hosted demo | It tests in the cloud and sends project details outside. The local browser check stays the gate. |
| A2A and Copilot Studio | Proposal | After the hosted Office | An outside agent needs a public HTTPS address and sign-in. Copilot Studio may also send chat history. |
| Magpie | Proposal | Do not run it | It pools accounts and reads the sign-ins of other tools. Keep only the idea of showing remaining quota. |

TestSprite and A2A details come from public pages and search results. Neither was
tried here. Check price, data handling and access again before any use.

## Order agreed in the plan

1. P5: compare Claude Code, Antigravity and FreeHand with the same small tasks.
   [Round 1](COMPARISON-P5.md) is done for the first two. FreeHand waits for a
   sign-in and an isolated machine. Another round needs the owner's approval.
2. P6: use those results to suggest a provider for each kind of task. The owner
   turns it on, and call, cost and retry limits stay.
3. P8 and P9: host the Office behind HTTPS with sign-in, separate workers,
   private backups and a tested restore. Needs approval before any purchase.
4. Then reconsider A2A and a cloud test service.
