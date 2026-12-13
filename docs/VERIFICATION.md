# Foundation verification

Local release check on 14 December 2026, Cairo time.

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

These are discovery and offline checks. No AI completion, paid run, external repository connection or production deployment was tested. No task in the implementation backlog has been marked complete.

Reproduce the offline checks with `node scripts/sync.mjs --check`, `node scripts/company.mjs check` and `node --test tests/office.test.mjs`. For agent discovery, use `claude agents --setting-sources project` or `opencode agent list` inside an authorized local configuration.
