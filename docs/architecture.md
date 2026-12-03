# Architecture and database

## Components

```mermaid
flowchart TB
  UI[React admin + overlay] -->|admin bearer only| HTTP[Fastify on 127.0.0.1]
  UI -->|read-only state channel| WS[Socket.IO]
  HTTP --> Validation[Strict Zod schemas]
  Validation --> Rules[Server-owned game rules]
  Rules --> TX[SQLite IMMEDIATE transaction]
  TX --> State[(game_state JSON snapshot)]
  TX --> Journal[(processed_events ID + digest)]
  TX --> Battles[(battle_history)]
  TX --> WS
  WS --> Overlay[Phaser presentation scene]
```

`src/server/domain.ts` contains shared event contracts and deterministic game rules. `src/server/store.ts` owns SQLite and transaction boundaries. `src/server/server.ts` constructs the local Fastify and Socket.IO service. `src/main.tsx` renders the simulator and the display. Phaser renders an authored geometric boss, arena and motion; it does not calculate combat.

The SQLite store uses `better-sqlite3` directly rather than adding Prisma. The demo has three small tables and needs a compact, explicit transaction that atomically updates one state snapshot, the deduplication ledger and the victory row; direct SQL keeps this boundary visible and testable.

## Tables

| Table              | Key fields                                                | Role                                                                                                                        |
| ------------------ | --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `game_state`       | singleton `id=1`, JSON `data`                             | Boss and stage, configurable encounter plan, roster, player XP/levels/damage/victories, revision, bounded recent event feed |
| `processed_events` | UUID primary key, SHA-256 content digest, result revision | Persistent duplicate detection and conflict rejection                                                                       |
| `battle_history`   | revision primary key, defeated stage/boss, event time     | One durable entry for each server-confirmed victory                                                                         |

State mutations and event journal writes commit together in a synchronous SQLite `BEGIN IMMEDIATE` transaction. A failed insert after the state update rolls the transaction back. WAL and foreign-key enforcement are enabled. The 250,000-ID cap prevents unbounded journal growth while preserving deduplication semantics; at the cap, new events fail closed.

## State ownership

The browser provides only a validated intent (event kind, a bounded synthetic amount, class, or simulator control). The server chooses the multiplier, actual damage (bounded by current HP), XP, levels, shared contributor rewards, victories, and next boss. A victory clears current battle contributions while preserving lifetime damage and player progression. Boss HP is clamped at zero before the single victory transition. Every committed operation advances one revision; exact retries do not.
