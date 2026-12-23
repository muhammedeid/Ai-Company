# Mobile office

## Activation

The web build includes a standalone manifest, 192 and 512 pixel icons, a network
status dialog and a public offline fallback. The office server includes the mobile resources.

```powershell
npm.cmd run test --workspace apps/web
npm.cmd run build --workspace apps/web
node --experimental-strip-types --test apps/web/src/mobile/mobile.test.mjs
node --test tests/mobile-server.test.mjs tests/office-server.test.mjs
```

These commands do not run a web listener. Server tests inject requests in memory.
The existing launcher binds to the computer's loopback address and accepts its
own Host and Origin only. A phone's loopback address points to the phone.
Physical device access requires separately approved private HTTPS infrastructure
with a device-trusted certificate and a reviewed same-origin gateway. Validate
the exact private origin before forwarding requests to loopback. Retain API
authentication, origin checks and the existing pairing limits. Do not expose
the port publicly or enable wildcard origins. See [the HTTPS gateway](../deploy/office/README.md) for the deployment example.

## Owner and device checks

1. On the approved private origin, open the office online and install from the
   browser menu or use Add to Home Screen. Check the icon and standalone launch.
2. Pair using the eight-digit code from the owner terminal. It expires after
   five minutes and works once. Five incorrect attempts lock pairing.
   This expiry applies to the pairing code only. Closing or reloading the page
   can require a new code. Press Enter in the owner terminal to show one without
   restarting Office. Never put credentials in a URL.
3. Check portrait and landscape at 360 and 390 CSS pixels in Arabic and English.
   Confirm that the reconnect button is reachable and a second tap does not
   start another probe. Verify keyboard focus and screen reader announcements.
4. Disconnect after installation. A loaded page blocks interaction when the
   browser reports offline. A fresh offline launch shows a public fallback.
   No writes are queued. Check the server state before retrying interrupted actions.
5. Reconnect. The dialog releases only after the live office page responds.
   The browser may report a connection even if the server is unreachable.
   Failed calls should be reconciled before resubmission.

Only the two icons and offline HTML enter the service worker cache. Bump its
cache version when changing these resources. Never cache an authenticated
page, a session, an approval or an API response. Device installation, real
touch input and rotation require physical verification.
