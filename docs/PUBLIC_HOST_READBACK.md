# TruthWeaver public host readback

A GitHub merge, a Vercel branch preview, Lovable editor metadata, and an active
Cloudflare Worker deployment are different pieces of evidence. Do not treat
one as a customer-facing release receipt.

A matching public version response also requires an explicit `Cache-Control: no-store` directive and an absent or zero `Age` header. Otherwise the verifier reports `CACHE_POLICY_UNVERIFIED` rather than counting a possibly cached response as release evidence. These headers are necessary checks, not independent proof of deployment freshness.

From a network that can reach the canonical host, take the active version UUID
from the Cloudflare deployment record for the TruthWeaver Worker and run:

    node scripts/verify-public-host.mjs ACTIVE_WORKER_VERSION_UUID

A match identifies the same Worker version returned by the canonical hostname's
existing public version endpoint. The verifier never follows redirects and
prints no response bodies. A missing/denied endpoint, SPA fallback, mismatched
identity, or unreachable host is not a match and exits nonzero. In particular,
failure to match is not proof of what Lovable release is serving the hostname.
Do not change DNS or republish merely to make this check pass.

To verify a Lovable-hosted rollout, use the public custom domain and independently
record the provider's published revision or a trusted public release marker. Do
not substitute the editor's latest commit. Separately verify the signed-out
public welcome, usable login/signup (or invite flow if applicable), and failure
of direct anonymous requests to private screens and server APIs. An expected
Worker version match proves none of those account flows.

CI exercises the verifier offline with synthetic responses. A live readback must
be run independently and tied to the observed release, not reported from a PR.
