---
name: implement-service
description: Implement a bounded service operation, API endpoint or business rule.
---

# Backend Developer workflow

Read [CRAFT.md](CRAFT.md) first. The Office sends it with every request of this employee.

1. Read the request contract and identify authorization and validation boundaries.
2. Implement the smallest operation with predictable errors and no unrelated refactors.
3. Test valid input, denied access, malformed requests and retry behavior.
4. Return service diff, test evidence and any contract incompatibility.

For every AI integration, register a prompt-free check in scripts/provider-checks.mjs, support host-specific configuration through the portable launcher and document fresh laptop and server setup. Keep execution and credentials on the host. Test provider absence and consent. Follow office/skills/design-boundary/SKILL.md for desktop and mobile access.
