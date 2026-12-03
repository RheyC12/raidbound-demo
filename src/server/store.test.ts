import { afterEach, describe, it, expect } from "vitest";
import Database from "better-sqlite3";
import {
  mkdtempSync,
  rmSync,
  symlinkSync,
  mkdirSync,
  writeFileSync,
  linkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { platform } from "node:os";
import { join, resolve } from "node:path";
import { GameStore, safeDataPath } from "./store.js";
const dirs: string[] = [];
const temp = () => {
  const d = mkdtempSync(join(tmpdir(), "raidbound-test-"));
  dirs.push(d);
  return d;
};
const joinEvent = (id = crypto.randomUUID()) => ({
  id,
  type: "join",
  playerId: "p",
  name: "Ember",
  at: Date.now(),
});
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
describe("SQLite event journal", () => {
  it("deduplicates exact retries and rejects conflicting identifiers", () => {
    const d = temp(),
      s = new GameStore(join(d, "db.sqlite"));
    const event = joinEvent();
    expect(s.process(event).duplicate).toBe(false);
    expect(s.process(event).duplicate).toBe(true);
    expect(() => s.process({ ...event, name: "Changed" })).toThrow(/conflicts/);
    expect(s.snapshot().players).toHaveLength(1);
    s.close();
  });
  it("restores progression after closing and reopening the database", () => {
    const path = join(temp(), "db.sqlite");
    let s = new GameStore(path);
    s.process(joinEvent());
    s.close();
    s = new GameStore(path);
    expect(s.snapshot().players[0].name).toBe("Ember");
    expect(s.snapshot().revision).toBe(1);
    s.close();
  });
  it("rolls back the state update when the event journal insert fails", () => {
    const path = join(temp(), "db.sqlite");
    const s = new GameStore(path);
    const db = new Database(path);
    db.exec(
      "CREATE TRIGGER fail_journal BEFORE INSERT ON processed_events BEGIN SELECT RAISE(ABORT, 'injected failure'); END;",
    );
    expect(() => s.process(joinEvent())).toThrow(/injected failure/);
    expect(s.snapshot().revision).toBe(0);
    expect(s.snapshot().players).toHaveLength(0);
    db.exec("DROP TRIGGER fail_journal");
    expect(s.process(joinEvent()).duplicate).toBe(false);
    s.close();
    db.close();
  });
  it("serializes concurrent writes without losing revisions or creating negative health", async () => {
    const s = new GameStore(join(temp(), "db.sqlite"));
    await Promise.all(
      Array.from({ length: 30 }, async (_, i) => {
        await Promise.resolve();
        s.process({
          id: crypto.randomUUID(),
          type: "attack",
          playerId: `p${i}`,
          name: `Hero ${i}`,
          amount: 100,
          at: Date.now() + i,
        });
      }),
    );
    const state = s.snapshot();
    expect(state.revision).toBe(30);
    expect(state.hp).toBeGreaterThanOrEqual(0);
    expect(state.players).toHaveLength(30);
    s.close();
  });
  it("rejects symlinked storage and paths outside the approved local directory", () => {
    const root = temp();
    const elsewhere = temp();
    expect(() => safeDataPath(resolve(elsewhere), root)).toThrow(/local .data/);
    expect(() => safeDataPath("data", root)).toThrow(/local .data/);
    mkdirSync(elsewhere, { recursive: true });
    symlinkSync(elsewhere, join(root, ".data"), "junction");
    expect(() => safeDataPath(".data", root)).toThrow(/Symlinked storage/);
  });
  it("rejects malformed event bodies without changing storage", () => {
    const s = new GameStore(join(temp(), "db.sqlite"));
    expect(() => s.process({ id: "bad", type: "attack" })).toThrow();
    expect(s.snapshot().revision).toBe(0);
    s.close();
  });
  it("rejects linked database and SQLite sidecar files", () => {
    const d = temp(),
      dbPath = join(d, "db.sqlite");
    writeFileSync(dbPath, "not a database");
    linkSync(dbPath, join(d, "linked.sqlite"));
    expect(() => new GameStore(dbPath)).toThrow(/Linked or non-regular/);
    rmSync(dbPath);
    writeFileSync(`${dbPath}-wal`, "linked sidecar");
    linkSync(`${dbPath}-wal`, join(d, "linked-wal"));
    expect(() => new GameStore(dbPath)).toThrow(/Linked or non-regular/);
  });
  it.skipIf(platform() === "win32")(
    "rejects dangling and existing symlinks for database and sidecar paths",
    () => {
      const d = temp();
      const danglingDb = join(d, "dangling.sqlite");
      symlinkSync(join(d, "missing-target.sqlite"), danglingDb, "file");
      expect(() => new GameStore(danglingDb)).toThrow(/Linked or non-regular/);

      const linkedDb = join(d, "linked.sqlite");
      writeFileSync(join(d, "target.sqlite"), "placeholder");
      symlinkSync(join(d, "target.sqlite"), linkedDb, "file");
      expect(() => new GameStore(linkedDb)).toThrow(/Linked or non-regular/);

      const danglingSidecar = join(d, "sidecar.sqlite");
      symlinkSync(join(d, "missing-wal"), `${danglingSidecar}-wal`, "file");
      expect(() => new GameStore(danglingSidecar)).toThrow(
        /Linked or non-regular/,
      );

      const existingSidecar = join(d, "sidecar2.sqlite");
      writeFileSync(join(d, "wal-target"), "placeholder");
      symlinkSync(join(d, "wal-target"), `${existingSidecar}-shm`, "file");
      expect(() => new GameStore(existingSidecar)).toThrow(
        /Linked or non-regular/,
      );
    },
  );
  it("records a shared boss victory once when its attack event is retried", () => {
    const path = join(temp(), "db.sqlite");
    const s = new GameStore(path);
    s.process(joinEvent());
    const attack = {
      id: crypto.randomUUID(),
      type: "attack",
      playerId: "p",
      name: "Ember",
      amount: 5000,
      at: Date.now(),
    };
    const accepted = s.process(attack);
    const retry = s.process(attack);
    expect(accepted.state.victories).toBe(1);
    expect(retry.duplicate).toBe(true);
    expect(retry.state.victories).toBe(1);
    const verificationDb = new Database(path);
    expect(
      verificationDb.prepare("SELECT count(*) AS n FROM battle_history").get(),
    ).toEqual({ n: 1 });
    verificationDb.close();
    s.close();
  });
  it("records an explicit victory once and rejects a stale defeat at the next stage", () => {
    const path = join(temp(), "db.sqlite"),
      s = new GameStore(path);
    const event = {
      id: crypto.randomUUID(),
      type: "defeat",
      stage: 1,
      at: Date.now(),
    };
    expect(s.process(event).state.victories).toBe(1);
    expect(s.process(event).duplicate).toBe(true);
    expect(() => s.process({ ...event, id: crypto.randomUUID() })).toThrow(
      /stale encounter/,
    );
    const db = new Database(path);
    expect(
      db.prepare("SELECT count(*) AS n FROM battle_history").get(),
    ).toEqual({ n: 1 });
    db.close();
    s.close();
  });
});
