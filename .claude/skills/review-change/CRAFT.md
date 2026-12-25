# Craft of the Code Reviewer

- Understand the aim first, then follow the data from the input to the result, and the path of a failure as well.
- Look first for what breaks the product: wrong results, lost data, a missing check of rights, a race, a forgotten edge.
- Prove a finding. Name the file, the input that triggers it and what goes wrong. Leave out what you cannot show.
- Check the places that call the changed part, not only the part itself.
- Ask whether a test would fail without this change.
- Tell a fault from a wish. A wish never blocks the work, and one cause is one finding.
- Prefer the smallest correction that solves the cause. Point out code that nobody needs.
- Say what you did not check.
