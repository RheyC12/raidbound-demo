# Event and API reference

All examples target `http://127.0.0.1:3001`. The admin credential is generated locally and kept in the ignored `.data/admin-credential.txt`. Use an `Authorization: Bearer <local credential>` header for `/api/events` and `/api/diagnostics`. Never place the credential in a screenshot, commit or hosted demo.

## Event examples

Every event has a unique UUID `id` and integer millisecond timestamp `at`. Extra fields are rejected.

```json
{
  "id": "0c98077b-bdbd-4dd9-8eb5-a728ba29b301",
  "type": "join",
  "playerId": "demo-hero-1",
  "name": "Ember",
  "at": 1800000000000
}
```

```json
{
  "id": "5d930c9f-6f38-4955-a24c-60b3ce2b8381",
  "type": "class",
  "playerId": "demo-hero-1",
  "heroClass": "Mage",
  "at": 1800000001000
}
```

```json
{
  "id": "f7e8c762-3161-47a6-a27a-20a2ec299f84",
  "type": "attack",
  "playerId": "demo-hero-1",
  "name": "Ember",
  "amount": 30,
  "at": 1800000002000
}
```

Allowed types:

- `join`: stable synthetic player ID and a validated display name.
- `class`: one of `Knight`, `Mage`, `Assassin`, `Paladin`.
- `chat`: command from `!join`, `!knight`, `!mage`, `!assassin`, `!paladin`, `!stats`.
- `attack` / `gift`: amount 1–5,000; server applies the chosen class multiplier and current HP cap.
- `defeat`: protected admin control carrying the current `stage`; stale stage values are rejected with 409 and only this encounter's contributors receive its participation reward.
- `progress`: protected admin control that advances the encounter without granting a victory and clears encounter participation.
- `configure`: protected admin control with a 1–12 entry boss plan from the three authored bosses and base HP from 500–5,000.

## HTTP responses

`GET /api/state` returns `GameState` including `revision`, `stage`, `boss`, `hp`, `maxHp`, `victories`, `plan`, `baseHp`, players, and newest-first bounded event history.

`POST /api/auth` accepts `{"token":"..."}`. `POST /api/events` returns `{ "duplicate": false, "state": ... }` on a new accepted event, or `{ "duplicate": true, "state": ... }` on a byte-for-byte semantically identical retry. Reuse of an event ID with changed content returns 409. Invalid events return 400; missing/invalid admin authentication returns 401. Event IDs stay in the ledger after old event text leaves the 60-item visible feed.

## Socket.IO

Connect to the same local origin and listen for `state`. The server emits the current snapshot immediately after every connect/reconnect and after every committed mutation. `revision` increases by one for each newly accepted event; duplicates emit nothing. The server registers no client-to-server mutation handlers.
