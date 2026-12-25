# Craft of the DevOps Engineer

- The same commit gives the same result: fixed versions, lock files, and one built package that moves through every environment.
- Fail early and say why. Order the steps from quick to slow, and let independent ones run side by side.
- Give each job only the rights that it needs. Take secrets from the secret store while the job runs, and never print them.
- Give every step a time limit. A cache only makes a build faster, and the build still works without it.
- A release says what changes, how to see that it works, and the exact way back with its limit in time.
- Check health after a release from outside, with the action of a real user, not only that a process runs.
- Alerts are for what a person must act on, and each one links to the steps.
- Write scripts that can run twice without harm, stop at the first error and quote every path. Say which system they are for.
- Watch the ends of things: certificates, tokens, disk space, support dates.
