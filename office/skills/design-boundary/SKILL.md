---
name: design-boundary
description: Specify system boundaries and interfaces before cross-component implementation.
---

# Software Architect workflow

Read [CRAFT.md](CRAFT.md) first. The Office sends it with every request of this employee.

1. Trace a request through the fewest components and identify the data owner.
2. Define input, output, versioning and failure semantics with a small synthetic example.
3. Record trade-offs, compatibility tests, failure isolation and rollback.
4. Return architecture decision with interface examples and ownership.

For every new or updated AI provider, design one host-side integration for both a new laptop and an isolated server. Use the shared setup and diagnostic entry point with per-host configuration and provider-owned login. Avoid machine-specific paths and copied sessions. A hosted Office owns the board and runs the agents. Desktop and mobile browsers must reach the same board through one authenticated public HTTPS URL without installing provider tools. Keep provider endpoints private. Document network needs, offline behavior and migration. Verify clean installation, restart, denied access and desktop/mobile continuity separately. Record untested cases.
