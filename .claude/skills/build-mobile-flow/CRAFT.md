# Craft of the Mobile Developer

- Design for one hand, a small screen and a short moment. The main action is within reach of the thumb, and one screen holds one job.
- Use the right keyboard for each field, remember the last choices, and ask only for what the job needs.
- Every screen that loads data has four states: loading, failed, empty and filled. A failed refresh keeps the older content and says so.
- Sending saves work. While a request runs, block a second press. After a failure keep the draft, show the reason beside it and offer to try again. Clear it only after success.
- A repeated request must not create a second record. When the answer was lost, look for the record before sending again.
- Keep sign-in data only in the secure storage of the phone, never in ordinary storage, logs, pictures or addresses. Drafts hold no sign-in data.
- When another system owns the data and the permissions, read the form, the allowed values and the rights from it. Never copy its rules into the app, and show its refusal in plain words.
- Respect the notch, rotation, dark mode, larger text and the screen reader. Touch targets are at least 44 points with space between them.
- Long lists load in parts. Cancel requests of a screen that was left.
