import test from "node:test";
import assert from "node:assert/strict";
import { planAutofix } from "../scripts/ci-autofix-plan.mjs";

const repo = { full_name: "jussray/truth-weaver" };
const sha = "a".repeat(40);
const run = () => ({
  id: 7, path: ".github/workflows/verify.yml", repository: repo, head_repository: repo,
  event: "push", head_branch: "main", status: "completed", conclusion: "failure",
  run_attempt: 1, head_sha: sha,
});
const fixture = () => {
  const job = { run_id: 7, run_attempt: 1, head_sha: sha, status: "completed" };
  return {
    trigger: run(), liveRun: run(), main: sha, totalCount: 2,
    jobs: [
      { ...job, id: 11, name: "verify", conclusion: "failure", steps: [
        { name: "Set up job", number: 1, conclusion: "failure" },
        { name: "Checkout exact PR or main commit", number: 2, conclusion: "skipped" },
      ] },
      { ...job, id: 12, name: "Live main and exact candidate ancestry", conclusion: "success", steps: [] },
    ],
  };
};

test("selects exactly one first-attempt runner setup failure, not commerce proof", () => {
  const result = planAutofix(fixture());
  assert.equal(result.retryJobId, 11);
  assert.equal(result.decision, "retry");
  assert.equal(result.paidProviderCheckoutVerified, false);
  assert.equal(result.signedWebhookVerified, false);
  assert.equal(result.buyerBoundPrivateReportVerified, false);
});

for (const [name, change] of Object.entries({
  "failed commerce test": (f) => { f.jobs[0].steps[0].conclusion = "success"; f.jobs[0].steps[1].conclusion = "failure"; },
  "partly executed candidate": (f) => { f.jobs[0].steps[1].conclusion = "success"; },
  "wrong workflow": (f) => { f.trigger.path = ".github/workflows/deploy.yml"; },
  "second attempt": (f) => { f.liveRun.run_attempt = 2; },
  "run reopened": (f) => { f.liveRun.status = "queued"; },
  "other repository": (f) => { f.liveRun.head_repository = { full_name: "other/truth-weaver" }; },
  "new main": (f) => { f.main = "b".repeat(40); },
  "fork PR": (f) => { f.trigger.event = "pull_request"; },
  "unexpected extra job": (f) => { f.totalCount = 3; },
  "duplicate job": (f) => { f.jobs[1].name = "verify"; },
  "bad job identity": (f) => { f.jobs[0].head_sha = "b".repeat(40); },
  "multiple failures": (f) => { f.jobs[1].conclusion = "failure"; },
  "missing steps": (f) => { delete f.jobs[0].steps; },
})) {
  test(`does not retry: ${name}`, () => {
    const data = fixture();
    change(data);
    assert.equal(planAutofix(data).retryJobId, null);
  });
}
