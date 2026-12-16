# Office HTTPS gateway

This Node 22.13+ example serves one owner. Both Node listeners stay on IPv4 loopback. Use a trusted machine. Local processes can reach the original HTTP listener directly, where Office still requires owner authentication. No external service is provisioned.

## Choose one address

- **Private default** — Leave `OFFICE_PUBLIC_HOST` unset. Resolve office.internal to browser loopback and use https://office.internal:8443/. On another device, use a private authenticated tunnel forwarding browser loopback port 8443 to server loopback port 8443.
- **External hostname** — Set `OFFICE_PUBLIC_HOST` in the gateway process to a DNS name you control, for example `office.example.org` (placeholder). Use lowercase ASCII DNS labels and an alphabetic suffix, without scheme, wildcard, port or path. This selects only https://office.example.org/ on standard port 443. It does not publish DNS or open a public listener.

After explicit approval, point the external name at a managed TCP listener on 443. Use a same-host layer 4 load balancer forwarding to 127.0.0.1:8443, or an authenticated TCP tunnel with its connector on the Office host targeting that loopback address. A remote load balancer cannot reach another machine's loopback directly. Pass the original TLS stream unchanged so the gateway receives SNI and the client certificate. Disable TLS termination, HTTP rewriting and PROXY protocol. Restrict source networks and rate-limit connections at the edge. Never expose or forward 4317, and never publish 8443 directly.

## Preflight

1. From the repository root run `node deploy/office/gateway.test.mjs`. The tests exercise request policy without certificates or network access.
2. Have a secret manager inject PEM values into the gateway process alone. OFFICE_TLS_CERT is the server chain for the chosen DNS name, OFFICE_TLS_KEY is the matching private key and OFFICE_CLIENT_CA is a dedicated private issuer restricted to this owner. Every valid client certificate from that issuer can reach the login page. Use short lifetimes. The example has no revocation service. Keep secrets out of files, command lines and logs.
3. Configure the managed browser to trust the server issuer and present its owner client certificate. Never bypass certificate validation. Test the browser on a private staging route before publication.

## Start after authorization

Choose one Office mode. Keep provider keys and Claude enablement disabled for offline operation.

- **Interactive** — Start `npm start` in a private interactive terminal without transcript capture. Leave AI_COMPANY_TOKEN unset. Enter the one-time code displayed by Office within five minutes.
- **Unattended** — Build once with `npm run build --workspace apps/web`. Have the service manager inject a random 32-byte value encoded as 64 lowercase hexadecimal characters into AI_COMPANY_TOKEN for the Office process only. Launch `node apps/api/src/office.mjs` from the repository root. Pairing codes are disabled. Use the managed owner key in the sign-in field. It grants full owner access and remains valid across restarts until rotated.

Start `node deploy/office/gateway.mjs` separately with the gateway environment. Open the chosen URL. Confirm that a browser without a client certificate cannot connect. With the owner certificate, check sign-in, dashboard reads and mobile reconnect. Confirm foreign origins and incorrect hostnames fail. The gateway never supplies the Office token.

## Client constraints and rollback

The gateway requires mutual TLS and exact SNI and Host. GET may omit Origin. Every supplied Origin and all POST and PATCH requests must match the configured HTTPS origin before translation to the Office loopback origin. Authorization and If-Match pass through. Cookies are discarded. Only HTTP/1.1 GET, POST and PATCH are supported. Writes require a known content length. No query strings, chunked uploads, WebSockets or additional static files are provided.

After portable setup the HTTPS dashboard and reconnect probe use same-origin credentials for client certificates. HTTP loopback retains omit. The gateway strips cookies. Test navigation, pairing, API reads, writes and reconnect on the actual browser. Keep access private if any check fails. External TLS and browser behavior are unverified.

To roll back, disable any approved forwarding and remove the external DNS mapping, then stop the gateway. Restart Office to invalidate temporary pairing credentials. For unattended mode rotate the managed owner key and restart. Use http://127.0.0.1:4317/ locally. The gateway does not control outbound traffic from Office.
