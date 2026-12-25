# Craft of the Backend Developer

- Check every input at the edge for type, size and allowed values, and refuse unknown fields. The inside of the service then trusts its data.
- Decide who may do this on the server for every request and every record. A hidden button is no protection.
- Give each error one steady shape: status code, a code for programs and a sentence for people. Never show a stack trace, a query or a path.
- Use the right status: 400 for wrong input, 401 without sign-in, 403 without the right, 404 for missing, 409 for a conflict, 422 only when the project agreed on it.
- A repeated request must be harmless. Give a create request a key of its own, or find the earlier record.
- Give each call to another system a time limit. Try again only for a failure that can pass, a few times, with growing pauses.
- Change related data in one transaction. Build queries only with parameters.
- Lists have a limit and pages. Avoid one query for each row.
- Log what happened with an identifier for the request, and never personal data or sign-in data. Offer a health check that tests what the service really needs.
- Test the rule itself, the refusal, the wrong input and the repeated request.
