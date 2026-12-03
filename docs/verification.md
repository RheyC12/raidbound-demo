# Verification record

This page records commands actually run in the local portfolio checkout. Results are updated after the final verification pass. Skipped tests are not counted as passes.

| Check                            | Result                      | Evidence            |
| -------------------------------- | --------------------------- | ------------------- |
| Node / pnpm                      | Node 22.19.0 / pnpm 10.34.9 | Local tool versions |
| `pnpm install --frozen-lockfile` | Pass                        | Lockfile committed  |
| Typecheck                        | Pass                        | `pnpm typecheck`    |
| Lint                             | Pass                        | `pnpm lint`         |
| Unit / database tests            | 14 passed, 0 failed         | `pnpm test`         |
| Browser integration              | 1 passed, 0 failed          | `pnpm test:e2e`     |
| Production build                 | Pass, Phaser chunk warning  | `pnpm build`        |
| Dependency audit                 | No known vulnerabilities    | `pnpm audit`        |

The browser integration uses the separate, ignored `.data/e2e` store and resets that test database before each run. It writes actual local application captures to `docs/screenshots/admin.png` and `docs/screenshots/overlay.png`. Total final test count: 15 passed (14 unit/database and 1 browser), zero failed, zero skipped. The build completes successfully; Vite warns that Phaser's minified vendor chunk is larger than 500 kB (1.19 MB, 318 kB gzip). No live platform connection, external service or operational database is used by verification.

GitHub Actions [CI run 47119232330](https://github.com/RheyC12/raidbound-demo/actions/runs/47119232330) completed successfully for commit `d888ba5458721606f24c9fb567064d6e938a5657`; all workflow steps passed. GitHub emitted a non-failing notice that the action releases selected for checkout, Node setup, artifact upload and pnpm setup are being run on Node 24 as the Node 20 action runtime is deprecated.
