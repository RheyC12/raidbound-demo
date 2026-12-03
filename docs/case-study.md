# Engineering case study: one event, one committed outcome

## Problem

A real-time boss overlay has to keep multiple browser surfaces in agreement while preventing retries, client-side tampering or concurrent requests from creating extra damage and rewards. This demo isolates that problem from live platforms and real user accounts.

## Design choices

1. **Validate before mutation.** A strict discriminated Zod union rejects unknown keys, malformed event IDs, unsafe names, invalid classes and out-of-range simulator damage.
2. **Deduplicate by identity and content.** SQLite records each UUID with a SHA-256 digest. A retry with the same event is harmless; conflicting content using an existing ID is a 409. Keeping the durable ledger up to 250,000 IDs avoids silently forgetting duplicate protection.
3. **Commit state and idempotency together.** A single immediate transaction updates the snapshot, adds the event ID and records a boss victory. If any step fails, the entire mutation rolls back.
4. **Make the server authoritative.** The browser sends an intent. Server rules decide class multipliers, damage, XP, level, shared rewards and transitions. Damage is clamped to available health, and battle contribution is distinct from lifetime damage.
5. **Keep rendering disposable.** React and Phaser consume snapshots. A reconnect receives the current revision and does not need a replay of historical animation events to reconstruct health or roster.
6. **Keep the demo bounded.** Names and payloads are capped, the roster is limited to 1,000 players, recent text history to 60 events, and accepted unique events to 250,000. Storage is local and rejects symlinked locations.

## Trade-offs and follow-up

SQLite synchronous writes are easy to inspect and make atomic state transitions straightforward for a local single-process demo. They are not a multi-server event bus or a high-volume distributed queue. A larger system would need an external ordered event log, multi-instance coordination, database migrations and load measurements. This repository intentionally does not add those services.

The classes and HP growth are sample rules, not a tuned competitive economy. Event timestamps are display metadata, so late delivery is applied in arrival order rather than retroactively rewinding a fight. There is no upstream live event adapter, and synthetic gift events have no monetary value.

## Evidence

Automated unit and database tests exercise strict validation, server damage, class progression, event ID replay/conflict, ordering, concurrent writes, transaction rollback, restart persistence, symlink rejection and single victory recording. The Playwright test exercises admin authentication, join, class choice, attack, live overlay update, duplicate rejection, victory, leaderboard state and reconnect synchronization. The actual local results belong in [`verification.md`](verification.md) after execution; CI results are linked from the README badge.
