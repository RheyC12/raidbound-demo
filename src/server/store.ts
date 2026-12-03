import Database from "better-sqlite3";
import { mkdirSync, lstatSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { PORTFOLIO_ROOT } from "./project-root.js";
import {
  applyEvent,
  eventDigest,
  eventSchema,
  initialState,
  type GameState,
} from "./domain.js";

export function safeDataPath(
  input = process.env.RAIDBOUND_DATA_DIR ?? ".data",
  projectRoot = PORTFOLIO_ROOT,
) {
  const root = resolve(projectRoot);
  const dir = isAbsolute(input) ? resolve(input) : resolve(root, input);
  const allowedBase = [resolve(root, ".data")].find((base) => {
    const child = relative(base, dir);
    return (
      dir === base ||
      (child !== "" &&
        child !== ".." &&
        !child.startsWith(`..${sep}`) &&
        !isAbsolute(child))
    );
  });
  if (!allowedBase)
    throw new Error("Storage must use the local .data directory");
  const verifyAncestors = () => {
    let current = dir;
    while (
      current === allowedBase ||
      current.startsWith(`${allowedBase}${sep}`)
    ) {
      try {
        if (lstatSync(current).isSymbolicLink())
          throw new Error("Symlinked storage is not allowed");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
      if (current === allowedBase) break;
      current = dirname(current);
    }
  };
  verifyAncestors();
  mkdirSync(dir, { recursive: true });
  verifyAncestors();
  const real = realpathSync(dir);
  const realRelative = relative(allowedBase, real);
  if (
    real === root ||
    realRelative === ".." ||
    realRelative.startsWith(`..${sep}`) ||
    isAbsolute(realRelative)
  )
    throw new Error("Storage escaped the project directory");
  return resolve(real, "raidbound.sqlite");
}
export class GameStore {
  private db: Database.Database;
  constructor(path = safeDataPath()) {
    mkdirSync(dirname(path), { recursive: true });
    for (const artifact of [path, `${path}-wal`, `${path}-shm`]) {
      let stat;
      try {
        stat = lstatSync(artifact);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
        throw error;
      }
      if (stat.isSymbolicLink() || !stat.isFile() || stat.nlink !== 1)
        throw new Error("Linked or non-regular database files are not allowed");
    }
    this.db = new Database(path);
    this.db.pragma("journal_mode = WAL");
    this.db.pragma("foreign_keys = ON");
    this.db.exec(
      "CREATE TABLE IF NOT EXISTS game_state (id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL); CREATE TABLE IF NOT EXISTS processed_events (id TEXT PRIMARY KEY, digest TEXT NOT NULL, result_revision INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS battle_history (revision INTEGER PRIMARY KEY, stage INTEGER NOT NULL, boss TEXT NOT NULL, defeated_at INTEGER NOT NULL);",
    );
    if (!this.db.prepare("SELECT id FROM game_state WHERE id=1").get())
      this.db
        .prepare("INSERT INTO game_state(id,data) VALUES(1,?)")
        .run(JSON.stringify(initialState()));
  }
  snapshot(): GameState {
    return JSON.parse(
      (
        this.db.prepare("SELECT data FROM game_state WHERE id=1").get() as {
          data: string;
        }
      ).data,
    ) as GameState;
  }
  process(input: unknown) {
    const event = eventSchema.parse(input);
    const digest = eventDigest(event);
    const run = this.db.transaction(() => {
      const found = this.db
        .prepare(
          "SELECT digest,result_revision FROM processed_events WHERE id=?",
        )
        .get(event.id) as
        | { digest: string; result_revision: number }
        | undefined;
      if (found) {
        if (found.digest !== digest)
          throw Object.assign(
            new Error("Event ID conflicts with previously processed content"),
            { statusCode: 409 },
          );
        return { duplicate: true, state: this.snapshot() };
      }
      const count = (
        this.db.prepare("SELECT count(*) AS n FROM processed_events").get() as {
          n: number;
        }
      ).n;
      if (count >= 250000)
        throw Object.assign(new Error("Event ledger capacity reached"), {
          statusCode: 503,
        });
      const prior = this.snapshot();
      const { state, defeated } = applyEvent(prior, event);
      this.db
        .prepare("UPDATE game_state SET data=? WHERE id=1")
        .run(JSON.stringify(state));
      this.db
        .prepare(
          "INSERT INTO processed_events(id,digest,result_revision) VALUES(?,?,?)",
        )
        .run(event.id, digest, state.revision);
      if (defeated)
        this.db
          .prepare(
            "INSERT INTO battle_history(revision,stage,boss,defeated_at) VALUES(?,?,?,?)",
          )
          .run(state.revision, prior.stage, prior.boss, event.at);
      return { duplicate: false, state };
    });
    return run.immediate();
  }
  close() {
    this.db.close();
  }
}
