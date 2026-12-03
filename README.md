# RAIDBOUND Demo

A planned local event-driven boss-battle demo inspired by my private livestream game, using simulated events rather than real platform accounts.

**Portfolio development status:** Planning / implementation pending. No runnable demo or test results are claimed yet.

**Author:** Rhey Christian S. Verunque · [Portfolio](https://rheyverunque-portfolio.vercel.app/) · [GitHub profile](https://github.com/RheyC12)

## Intended stack

TypeScript, React, Phaser 3, Fastify, Socket.IO, SQLite, Vitest.

## Planned demonstration scope

- Server-authoritative boss state and damage rules
- Simulated chat and gift events with deduplication
- Hero selection, player progression and leaderboard
- Real-time read-only game overlay and authenticated admin simulator

## Acceptance tests

- Duplicate, malformed and out-of-order events
- Authoritative damage and progression invariants
- Persistence and reconnect state synchronization
- Admin authorization and browser overlay smoke test

## Safety and publication boundaries

No live TikTok/TikFinity connections, actual viewer identities, tokens, databases, copyrighted art or audio, monetization or live gift mappings. Use fictional events and original procedural graphics.

This independent portfolio repository must not connect to or modify any operational application or service. All default data is synthetic. Development, tests and screenshots must use isolated local or disposable CI environments. See [AGENTS.md](AGENTS.md) for implementation instructions.

## Delivery requirements

Before publication, add reproducible local setup, architecture and API/workflow documentation, meaningful automated tests and CI, synthetic screenshots where relevant, a security and history review, and accurate limitations. Replace this planning status only with verified implementation evidence. No license is granted at this stage.
