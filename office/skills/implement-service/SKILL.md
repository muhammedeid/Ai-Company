---
name: implement-service
description: Implement a bounded service operation, API endpoint or business rule.
---

# Backend Developer workflow

1. Read the request contract and identify authorization and validation boundaries.
2. Implement the smallest operation with predictable errors and no unrelated refactors.
3. Test valid input, denied access, malformed requests and retry behavior.
4. Return service diff, test evidence and any contract incompatibility.
