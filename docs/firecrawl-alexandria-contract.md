# Alexandria — Official U.S. Code citation discovery

Status: catalogue contract observed; application execution NOT implemented or verified. This is a release-planning contract, not deployment authority.

Catalogue fingerprint: `cec12749df7b839aa72ba47566def0587e967748a4d52dc7983ac980960dcf76` (observed 2026-11-28 America/New_York).

## Supported request

The following is an example of the discovered Alexandria MCP provider call, not an HTTP endpoint, not an executed request, and not evidence of a result.

```json
{
  "provider": "govinfo-gov",
  "capability": "legislation/uscode_section",
  "options": {
    "title": 5,
    "section": "552"
  }
}
```

Scope: One explicit U.S. Code citation. Validate title 1–54; section must match ^[0-9][0-9A-Za-z.\\-]{0,19}$; optional edition year 1994–2100. Do not transmit case facts, client names, private legal questions, or files.

## Evidence mapping

granule_id, package_id, edition_year, heading, details_url, html_url, pdf_url, observed_at_ms. An omitted year asks for the most recent edition; returned edition is not proof of current legal applicability.

All outputs are untrusted candidate evidence; authorizing=false, verificationState=UNKNOWN. Record exact provider/capability, observation time where available, source identifier and source URL; distinguish retrieval from publication time. Do not promote a source by provider reputation alone.

## Runtime boundary

Require verified owner, separate consent, durable one-attempt quota, source-domain checks and existing independent legal verification. A citation lookup cannot determine a legal outcome.

Do not expose credentials in frontend code. Reject unknown capability IDs, private input, disabled access, missing budget reservation, provider errors, and unrecognized response shapes. Bound responses; no automatic retries after an ambiguous charge. Do not accept third-party data terms programmatically.

## Release blockers

- Confirm the supported standalone application transport and authentication from official documentation; the connected chat MCP is not itself an application runtime credential.
- Confirm provider eligibility, terms and per-call credit cost with the account administrator. No paid call was made for this contract.
- Bind the capability to verified authorization and atomic durable budget; validate against bounded recorded fixtures and authorized staging execution.
- Require exact-head CI, security review including GitGuardian where configured, deployment readback and rollback plan before enabling the feature.

Official integration reference: https://docs.firecrawl.dev/features/alexandria (standalone transport not verified in this review).
