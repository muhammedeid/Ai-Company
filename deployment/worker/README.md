# Worker isolation drill

From the repository root run `node --test tests/worker-boundary.test.mjs`.

1. Check that the synthetic checkout permits one read-only regular file and the read tool. The plan must explicitly deny outbound traffic, environment inheritance and credentials.
2. Change one field at a time. A host mount, alias, link, extra tool or missing evidence must leave the drill waiting even after a completion signal.
3. Abort before starting and while pending. Late completion must stay cancelled. At the deadline, expect timeout even if a later report claims an earlier finish.

The harness compares JSON fixtures and uses simulated elapsed time. It never opens a mount, starts a worker or contacts a provider. Its evidence flags are test inputs. A passing drill provides no assurance about OS enforcement. Keep real workers disabled until a trusted supervisor independently verifies isolation and enforces deadlines and cancellation.
