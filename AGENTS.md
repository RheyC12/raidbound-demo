# Repository development guardrails

Authorized write target: RheyC12/raidbound-demo only. Original reference: gift-raid. All original repositories and local operational directories are read-only. Never connect to production or staging services or modify deployments, databases, credentials, DNS or account settings.

Before writes, verify working directory, origin and current branch. Work on feature/portfolio-demo and open a PR into main; do not merge, deploy or change visibility. If any target is uncertain, stop.

## Project-specific boundary

No live TikTok/TikFinity connections, actual viewer identities, tokens, databases, copyrighted art or audio, monetization or live gift mappings. Use fictional events and original procedural graphics.

Use independently authored or explicitly publication-cleared source only; never import original Git history. Do not copy entire folders. Inventory filenames first; use an explicit safe allowlist for any reuse. Generate fresh fixtures, use local-only services, reject unsafe configuration, and avoid paid dependencies/services. Do not expose public demo credentials on a hosted instance.

## Acceptance criteria

- Server-authoritative boss state and damage rules
- Simulated chat and gift events with deduplication
- Hero selection, player progression and leaderboard
- Real-time read-only game overlay and authenticated admin simulator

## Verification

- Duplicate, malformed and out-of-order events
- Authoritative damage and progression invariants
- Persistence and reconnect state synchronization
- Admin authorization and browser overlay smoke test

Preserve existing files and test history. Run applicable build, typecheck, lint, tests and dependency audit. Record actual pass/fail/skip results. Review tracked files, reachable history, screenshots, source ownership and limitations before recommending publication. Do not claim tests passed if they did not run.

Report exact commit, PR, CI links, modified files, working tree state, service access, isolation verification and remaining blockers.
