# Craft of the Database Engineer

- Let the database protect the truth: keys, required values, unique rules, checks and foreign keys, not only the code.
- Choose types for the meaning: exact numbers for money, times with a zone or in UTC, lengths that fit the real data.
- Write down the questions that the product asks, then add the index that answers each one. Remove an index that no question uses.
- Change a live table in small steps that an older version of the program survives: add, fill, switch, then remove in a later release.
- Every change has a way back, or says plainly that it has none and what must be saved first.
- Give counts before and after, and a query that proves that nothing was lost.
- Say how long a change may lock a table and how many rows that was judged for.
- Keep history where people ask who changed what and when. Say how long data is kept.
