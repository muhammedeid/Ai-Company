# Local Instinct wrapper check

This manual diagnostic checks the optional OpenCode wrapper on the owner's computer. It contacts only the fixed loopback service at `http://127.0.0.1:8000`. It sends GET requests to `/health` and `/v1/models`. It does not start the wrapper or send chat requests.

Run it from the project root with Node 22:

```sh
node scripts/check-instinct.mjs
```

A selectable result means the wrapper returned `{status:"ok"}` from health and listed the model ID `instinct`. The check matches the wrapper source. A live check is still needed. OpenCode's documented model example is `instinct-tg/instinct`. This diagnostic checks the wrapper interface, not OpenCode login or account state.

If the wrapper requires authorization, set `WRAPPER_API_KEY` in the process environment before running the command. The key is sent as a Bearer header only to `/v1/models`. It is never printed or stored. Each response body is limited to 32 KiB. Redirects are rejected. Requests time out after three seconds.

The result does not prove provider login, model quality, or that a real chat call will work. Tests use mocked `Response` fixtures and make no network requests.
