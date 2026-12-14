# One-use owner approval

The fixture uses opaque local labels, a synthetic diff and integer cost units.
It authorizes no real spend or dispatch. The owner alone issues a grant.

For each case start with a fresh grant for the baseline request at the given
policy revision and expiry. Apply only the listed request overrides. The gate
supplies the clock and current policy revision. Expiry is exclusive. Run the
expected decisions in order against the same grant. Each operation listed in
`denyWithoutGrant` also needs a separate attempt with no grant.

Match actor, project, operation and destination exactly. Bind the revision,
diff and approved ceiling in the grant digest using SHA-256 over UTF-8
`JSON.stringify([revision, content, ceiling])`. Reject unknown or invalid cost
and any estimate above that ceiling. A higher ceiling requires fresh consent.

Immediately before simulated dispatch, atomically consume the matching unused
grant and record a minimal event. Keep content out of logs. Denial leaves the
grant unchanged. Never retry a consumed grant.
