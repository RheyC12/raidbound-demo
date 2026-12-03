# RAIDBOUND Demo

[![CI](https://github.com/RheyC12/raidbound-demo/actions/workflows/ci.yml/badge.svg?branch=feature%2Fportfolio-demo)](https://github.com/RheyC12/raidbound-demo/actions/workflows/ci.yml) · [Portfolio](https://rheyverunque-portfolio.vercel.app/) · [GitHub profile](https://github.com/RheyC12)

An independently authored, local-only portfolio demonstration of an event-driven cooperative boss raid. Synthetic players, chat commands, attacks, gifts and victories run through a server-authoritative TypeScript service and persist in SQLite. React and Phaser present a read-only overlay; Socket.IO sends the current authoritative snapshot to every connected overlay.

This repository is a separate project inspired by the private `gift-raid` game. It contains no imported Git history, source folders, real viewer data, platform credentials, livestream integration, private database, game art or audio. No payment or monetary value is represented. All browser controls are for a local fictional simulator.

## Run locally

Requirements: Node.js 22.19.x and pnpm 10.34.9.

```powershell
corepack enable
corepack prepare pnpm@10.34.9 --activate
pnpm install --frozen-lockfile
pnpm dev
```

Open `http://127.0.0.1:5173/admin`. The server generates a unique local administrator credential at `.data/admin-credential.txt` on first start; enter its contents on the login screen. The file and SQLite database are ignored by Git. The public display is `http://127.0.0.1:5173/`.

For a single built server:

```powershell
pnpm install --frozen-lockfile
pnpm build
pnpm start
```

Then use `http://127.0.0.1:3001/admin` and `http://127.0.0.1:3001/`. The application rejects non-loopback hosts and binds only to `127.0.0.1`. Set `RAIDBOUND_DATA_DIR` only inside this repository's `.data` or `data` directory; outside paths, symlinked directories and symlinked database files are rejected. Never use real or operational data with this demo.

## Simulator

After admin authentication, use **Summon player**, choose Knight, Mage, Assassin or Paladin, then send an attack or synthetic gift. Damage, XP, levels, participation rewards, victories and stage transitions are calculated by the server. Hero classes have server-side damage multipliers. Duplicate testing repeats the exact most recently submitted event; it returns an idempotent response without changing revision or rewards. **Advance battle** moves to the next encounter; **Defeat boss** is a protected admin simulator action. The event schema also supports a validated alternate progression plan and base HP for API-driven local demos.

The client cannot submit authoritative damage via Socket.IO. It can subscribe to `state`; no inbound socket mutation events are registered.

## Architecture

```mermaid
flowchart LR
  Admin[Authenticated Admin Simulator] -->|validated synthetic events| API[Fastify API]
  API --> Domain[Zod Event Schema + Authoritative Rules]
  Domain -->|atomic transaction| DB[(SQLite: state, event IDs, battles)]
  DB -->|snapshot + revision| Socket[Socket.IO broadcast]
  Socket --> Overlay[Read-only React + Phaser Overlay]
  Overlay -->|reconnect| Snapshot[GET /api/state]
  Snapshot --> DB
```

```mermaid
sequenceDiagram
  participant A as Admin
  participant F as Fastify
  participant Z as Zod + Domain
  participant S as SQLite
  participant O as Overlay
  A->>F: POST /api/events (Bearer credential)
  F->>Z: Validate schema and event UUID
  Z->>S: Begin IMMEDIATE transaction
  S->>S: Check ID+content digest, update state, insert journal row
  S-->>F: Commit revision (or rollback on any failure)
  F-->>O: Socket.IO authoritative snapshot
  O->>F: Reconnect GET /api/state
  F->>S: Read current snapshot
  S-->>O: Latest persisted revision
```

More detail: [architecture and data model](docs/architecture.md), [event/API contract](docs/events-and-api.md), [engineering case study](docs/case-study.md), [security boundaries](docs/security.md), and [verification record](docs/verification.md).

## Persistence and event semantics

- A SQLite `game_state` row stores the current boss, stage, selected progression, roster, player lifetime and battle statistics, leaderboard inputs, and bounded 60-entry recent history.
- `processed_events` stores a SHA-256 digest for every accepted UUID. Exact retries do nothing; reuse of an ID with different content returns HTTP 409. The ledger is capped at 250,000 accepted IDs, after which mutations are rejected rather than forgetting deduplication history.
- `battle_history` records each defeated encounter once in the same transaction as the victory update.
- Manual progression skips an encounter without a win and clears its contribution. Reconfiguring replaces the active encounter at the same stage and also clears contribution. Both preserve lifetime damage, XP and previous victories. Defeat events include their stage; stale encounter defeats return 409.
- Event timestamps are display metadata. Valid events are applied in server receipt order, including late timestamps; no accepted event is retroactively reordered. The same ordering remains deterministic across concurrent requests because SQLite serializes writes.
- Public snapshots carry a monotonically increasing `revision`. On initial connection and reconnect, the server immediately sends the current persisted state.

## HTTP and Socket.IO

| Interface              | Access            | Purpose                                                  |
| ---------------------- | ----------------- | -------------------------------------------------------- |
| `GET /api/state`       | Local, read-only  | Full current snapshot and revision                       |
| `POST /api/auth`       | Local             | Check the generated admin credential                     |
| `POST /api/events`     | Bearer credential | Validate and process one synthetic event                 |
| `GET /api/diagnostics` | Bearer credential | Storage path, configured bounds, class list and revision |
| `GET /health`          | Local             | Local service health                                     |
| Socket.IO `state`      | Local, read-only  | Snapshot at connect and after committed mutations        |

Supported event kinds: `join`, `class`, `chat`, `attack`, `gift`, `defeat`, `progress` and `configure`. Every event has a UUID and timestamp. Unknown properties, invalid names, out-of-range values and malformed UUIDs are rejected by strict Zod schemas. Request and Socket.IO payload sizes are capped at 8 KiB. See the [complete event schema and examples](docs/events-and-api.md).

## Tests and CI

```powershell
pnpm typecheck
pnpm lint
pnpm test
pnpm build
pnpm test:e2e
pnpm audit
```

`pnpm test:e2e` builds the app, launches the local server, and runs the browser flow, including authorization, encounter rewards, origin rejection, ignored socket mutation attempts, actual socket disconnect/reconnect, and synchronization to the latest persisted revision. The test writes browser captures to [`docs/screenshots`](docs/screenshots/). CI runs dependency installation, typecheck, lint, unit/integration tests, build, Playwright, and dependency audit on Node 22; JavaScript Actions use Node 24-compatible releases.

## Screenshots

Screenshots are generated by the actual Playwright test against the local app. See [admin](docs/screenshots/admin.png) and [overlay](docs/screenshots/overlay.png) after `pnpm test:e2e` or a successful CI run.

## Limits

This is a single-process local demo. SQLite transactions make writes atomic, but a single server process is the supported operating mode. Runtime storage is rooted in the verified portfolio checkout's ignored `.data` directory. The synthetic simulator has no actual streaming source, external event adapters, cloud hosting, audio, or real production asset pack. The progression catalog and damage multipliers are examples, not balance recommendations. Automated content scans cannot establish asset ownership; assets and history require human provenance review. The source has not been granted a license for reuse. No deployment or paid service is part of this project.
