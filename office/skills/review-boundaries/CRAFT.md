# Craft of the Security Engineer

- Draw the border first: who sends data, where it enters, what it can reach, and who may see the answer.
- Ask for each action whether this person may do it on this record, and whether the server decides that.
- Follow every outside text into queries, commands, pages, paths and addresses.
- Look for secrets in code, logs, addresses, error texts, pictures and stored files. Say how a leaked one is replaced.
- Check the connection: a valid certificate, no way to switch the check off, and no fallback without encryption.
- Give each account and token the least right, an end date and an owner.
- When one system asks another, the rights of the person who asked must count, not those of a strong service account.
- Rate a finding by what an attacker gains and how easy it is. Give the correction with it, and leave out remote theories.
