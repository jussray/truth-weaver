# Dependency security checks

Use the committed Bun lockfile and the Bun version pinned in GitHub's Verify workflow. Run `bun install --frozen-lockfile`, `bun audit`, `bun run typecheck`, `bun run test`, and `bun run build` before proposing a lockfile refresh.

- PDF.js is pinned to `6.2.108` for [GHSA-hq66-cqwq-w95j](https://github.com/advisories/GHSA-hq66-cqwq-w95j). Use the loading task's `destroy()` in both on-device PDF paths, including when loading fails. Preserve the existing size and page limits and keep files on the device.
- Zod is pinned to `4.6.6` for [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5). The override also removes the older nested copies that remain compatible with the TanStack tooling's Zod 4 ranges.
- A targeted dependency check does not clear other audit findings or prove deployment. Classify remaining findings by installed dependency path, affected workflow or runtime, and a supported upgrade range before making further changes.
