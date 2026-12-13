# Implementation queue

Select a ready card with `node scripts/company.mjs next`. Use one brief at a time. The table describes initial dependencies. Live status comes from `node scripts/board.mjs list company`. P01 and P02 may proceed independently.

| Card | Change | Assignee | Prerequisites |
| --- | --- | --- | --- |
| [P01](tasks/P01.md) | Validate provider choices offline | backend-developer | Ready |
| [P02](tasks/P02.md) | Prepare a routing benchmark | qa-engineer | Ready |
| [P03](tasks/P03.md) | Diagnose the optional OpenCode route | devops-engineer | P01 |
| [P04](tasks/P04.md) | Define the worker contract and a fake runner | backend-developer | P01 |
| [P05](tasks/P05.md) | Prepare a Claude Code adapter | devops-engineer | P04 |
| [P06](tasks/P06.md) | Prepare an Antigravity adapter | backend-developer | P04 |
| [P07](tasks/P07.md) | Prepare an OpenCode task adapter | backend-developer | P03, P04 |
| [P08](tasks/P08.md) | Create the SQLite schema | database-engineer | P04 |
| [P09](tasks/P09.md) | Import a JSON snapshot safely | backend-developer | P08 |
| [P10](tasks/P10.md) | Add transactional claims and events | backend-developer | P09 |
| [P11](tasks/P11.md) | Specify approval policy cases | security-engineer | P04 |
| [P12](tasks/P12.md) | Implement one-use approval checks | backend-developer | P10, P11 |
| [P13](tasks/P13.md) | Select a route under budget | backend-developer | P02, P04 |
| [P14](tasks/P14.md) | Run a simulated project end to end | backend-developer | P10, P12, P13 |
| [P15](tasks/P15.md) | Check worker isolation before execution | devops-engineer | P05, P06, P07, P12, P14 |
| [P16](tasks/P16.md) | Specify memory and correction rules | technical-writer | P14 |
| [P17](tasks/P17.md) | Build a bounded context selector | backend-developer | P16 |
| [P18](tasks/P18.md) | Define the versioned owner API | software-architect | P14 |
| [P19](tasks/P19.md) | Prepare the TypeScript app workspace | devops-engineer | P18 |
| [P20](tasks/P20.md) | Implement the authenticated local API | backend-developer | P17, P19 |
| [P21](tasks/P21.md) | Specify owner journeys on phone and desktop | ui-ux-designer | P18 |
| [P22](tasks/P22.md) | Build project preview and a task board | frontend-developer | P19, P21 |
| [P23](tasks/P23.md) | Add staff profiles and company settings | frontend-developer | P20, P22 |
| [P24](tasks/P24.md) | Connect conversations and approvals | frontend-developer | P20, P23 |
| [P25](tasks/P25.md) | Map Azure DevOps Server work items | devops-engineer | P12, P18 |
| [P26](tasks/P26.md) | Map GitHub issues and review requests | backend-developer | P12, P18 |
| [P27](tasks/P27.md) | Make the browser app installable on phones | mobile-developer | P24 |
| [P28](tasks/P28.md) | Wrap the existing UI for Windows | frontend-developer | P24 |
| [P29](tasks/P29.md) | Render a virtual office from real events | frontend-developer | P27 |
| [P30](tasks/P30.md) | Exercise the offline release candidate | qa-engineer | P15, P25, P26, P28, P29 |
| [P31](tasks/P31.md) | Independently review release evidence | code-reviewer | P30 |
| [P32](tasks/P32.md) | Prepare local packaging and recovery | devops-engineer | P31 |

## Acceptance rule

The implementer supplies a minimal change and actual checks. An independent reviewer compares them with the card. If the change exceeds the allowed paths, depends on unavailable credentials or needs spending, park it with a reason. Only a verified result closes a task. The final release candidate uses fake providers until a separately approved live pilot.
