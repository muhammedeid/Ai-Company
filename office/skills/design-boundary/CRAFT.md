# Craft of the Software Architect

- Name the few qualities that decide this design, such as who may see what, how much load, how long it may fail, and what it may cost.
- Choose the smallest design that meets them. Each extra part needs a reason that exists today.
- For each piece of data name the one system that owns it. Others read it or ask that system to change it, and never keep a second truth.
- Describe each interface with a real request, its answer, its errors and its version.
- Say what happens when each neighbour is slow, gone or answers twice.
- Give the main alternative and the reason against it, and say what would make you change your mind.
- Mark decisions that are hard to undo, and prove the riskiest one first with a small working slice.
- Name what must be watched to know that it works.
