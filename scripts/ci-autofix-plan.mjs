import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const repo = "jussray/truth-weaver";
const path = ".github/workflows/verify.yml";
const names = new Set(["verify", "Live main and exact candidate ancestry"]);
const checkoutProof = {
  paidProviderCheckoutVerified: false,
  signedWebhookVerified: false,
  buyerBoundPrivateReportVerified: false,
};

export function planAutofix({ trigger, liveRun, main, jobs, totalCount }) {
  const result = (decision, reason, retryJobId = null) => ({
    schema: "truthweaver/ci-autofix@v1",
    decision,
    reason,
    retryJobId,
    ...checkoutProof,
  });
  const validRun = (run) =>
    Number.isSafeInteger(run?.id) && run.id > 0 && run?.path === path &&
    run?.repository?.full_name === repo && run?.head_repository?.full_name === repo &&
    run.event === "push" && run.head_branch === "main" && run.status === "completed" &&
    run.conclusion === "failure" && run.run_attempt === 1 && /^[a-f0-9]{40}$/.test(run.head_sha);

  if (!validRun(trigger) || !validRun(liveRun) ||
      trigger.id !== liveRun.id || trigger.head_sha !== liveRun.head_sha ||
      liveRun.head_sha !== main) return result("hold", "stale-or-ineligible-run");

  if (!Array.isArray(jobs) || totalCount !== names.size || jobs.length !== totalCount ||
      new Set(jobs.map((job) => job?.name)).size !== names.size ||
      !jobs.every((job) => names.has(job?.name) && job.run_id === liveRun.id &&
        job.run_attempt === 1 && job.head_sha === main && job.status === "completed" &&
        Number.isSafeInteger(job.id) && job.id > 0)) {
    return result("hold", "incomplete-or-unexpected-job-metadata");
  }

  const failed = jobs.filter((job) => job.conclusion !== "success");
  if (failed.length !== 1 || failed[0].conclusion !== "failure") {
    return result("hold", "multiple-or-unclassified-failures");
  }
  const job = failed[0];
  const steps = job.steps;
  // No log matching: retry only the platform's first runner-setup step, before any product step ran.
  if (!Array.isArray(steps) || steps[0]?.name !== "Set up job" || steps[0]?.number !== 1 ||
      steps[0]?.conclusion !== "failure" || !steps.slice(1).every((step) =>
        step.conclusion === "skipped" ||
        (step.name === "Complete job" && step.conclusion === "success"))) {
    return result("hold", "source-ci-or-provider-handoff");
  }
  return result("retry", "runner-setup-failed-before-product-steps", job.id);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
  const liveRun = JSON.parse(readFileSync(process.argv[2], "utf8"));
  const { jobs, total_count: totalCount } = JSON.parse(readFileSync(process.argv[3], "utf8"));
  console.log(JSON.stringify(planAutofix({ trigger: event.workflow_run, liveRun, main: process.argv[4], jobs, totalCount })));
}
