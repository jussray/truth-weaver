# Truth Weaver inquiry activity totals

This optional product metric counts committed inbox creation, workflow updates
(status or conversion link changes), and deletion. No-ops, rolled-back writes,
cross-account attempts, anonymous sessions, and administrative cascades are not
counted. Existing daily account activity consent does not enable these totals.
The separate preference defaults off and turning it off stops future counting.

The internal schema stores three lifetime totals only. There are no per-account
or per-inquiry event rows, dates, content fields, or third-party requests, and
there is no dashboard or public API. The service role can read the totals apart
from the customer-facing API. Previously counted actions cannot be attributed
to or subtracted for any individual; no historic inquiries are backfilled.

The existing isolated PostgreSQL proof covers both opt-ins, real inquiry RLS,
revocation, rollback, and direct-access denial. Deployment requires the approved
Supabase migration before the UI option becomes available. Existing preferences
continue to use the prior columns if the new one is not yet available. This
source change is not evidence of a signed-in production session.

To disable collection, remove the trigger through a separately reviewed forward
migration. This leaves all inquiries and earlier account preferences untouched.
