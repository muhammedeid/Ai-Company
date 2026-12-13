# Historical foundation verification

This is a past snapshot of local checks recorded on 14 December 2026, Cairo time. Its figures describe that check only.

| Check | Observed |
| --- | --- |
| Node.js 22.19.0 | Board and profile scripts run without installing packages |
| npm run check | 14 source profiles, 42 generated copies and 32 planning cards |
| npm test | Eight checks passed using disposable boards |
| Claude Code 2.1.126 | All 14 project agents listed with temporary local configuration |
| OpenCode 1.18.28 | All 14 subagents listed with an isolated temporary profile |
| OpenCode personal settings | Access restricted in the test environment |
| Antigravity | Desktop executable located. CLI availability not verified |
| Instinct | Exact model ID, local API and billing not verified |

P01–P07 cover offline provider validation and adapters with synthetic tests and injected workers. This foundation snapshot did not test live AI completions, paid runs, external repository connections or production deployments.

The [GitHub Actions office-tests workflow](https://github.com/muhammedeid/Ai-Company/actions/workflows/office-tests.yml) runs the project checks with Node.js 22. The workflow run history is the evidence for actual CI results. These CI checks do not verify live provider access.

Reproduce the local offline checks with `node scripts/sync.mjs --check`, `node scripts/company.mjs check` and `node --test tests/office.test.mjs`. For agent discovery, use `claude agents --setting-sources project` or `opencode agent list` inside an authorized local configuration.
