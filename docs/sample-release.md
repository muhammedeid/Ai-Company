# Staging release requirements

Deploy only to staging during the test window. Production changes require a separate approval.

The /health endpoint must return HTTP 200 on three consecutive checks after deployment.
If two consecutive checks fail, restore the previous build and verify the endpoint again.
Record the build ID, validation results and rollback decision in the release notes.
