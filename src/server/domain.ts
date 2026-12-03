import { createHash } from "node:crypto";
import { z } from "zod";
export const classes = ["Knight", "Mage", "Assassin", "Paladin"] as const;
const safeName = z
  .string()
  .trim()
  .min(1)
  .max(24)
  .regex(/^[\p{L}\p{N} _.-]+$/u);
const id = z.string().uuid();
const playerId = z.string().min(1).max(64);
const at = z.number().int().positive();
export const eventSchema = z.discriminatedUnion("type", [
  z
    .object({ id, type: z.literal("join"), playerId, name: safeName, at })
    .strict(),
  z
    .object({
      id,
      type: z.literal("class"),
      playerId,
      heroClass: z.enum(classes),
      at,
    })
    .strict(),
  z
    .object({
      id,
      type: z.literal("chat"),
      playerId,
      name: safeName,
      command: z.enum([
        "!join",
        "!knight",
        "!mage",
        "!assassin",
        "!paladin",
        "!stats",
      ]),
      at,
    })
    .strict(),
  z
    .object({
      id,
      type: z.enum(["attack", "gift"]),
      playerId,
      name: safeName,
      amount: z.number().int().min(1).max(5000),
      at,
    })
    .strict(),
  z
    .object({
      id,
      type: z.literal("defeat"),
      stage: z.number().int().positive(),
      at,
    })
    .strict(),
  z.object({ id, type: z.literal("progress"), at }).strict(),
  z
    .object({
      id,
      type: z.literal("configure"),
      plan: z
        .array(
          z.enum([
            "The Ashen Warden",
            "The Hollow Queen",
            "The Starved Colossus",
          ]),
        )
        .min(1)
        .max(12),
      baseHp: z.number().int().min(500).max(5000),
      at,
    })
    .strict(),
]);
export type GameEvent = z.infer<typeof eventSchema>;
export interface Player {
  id: string;
  name: string;
  heroClass: (typeof classes)[number];
  xp: number;
  level: number;
  damage: number;
  battleDamage: number;
  victories: number;
}
export interface GameState {
  revision: number;
  stage: number;
  boss: string;
  hp: number;
  maxHp: number;
  victories: number;
  plan: string[];
  baseHp: number;
  players: Player[];
  history: Array<{
    id: string;
    type: string;
    text: string;
    at: number;
    damage?: number;
  }>;
}
export const initialState = (): GameState => ({
  revision: 0,
  stage: 1,
  boss: "The Ashen Warden",
  hp: 1200,
  maxHp: 1200,
  victories: 0,
  plan: ["The Ashen Warden", "The Hollow Queen", "The Starved Colossus"],
  baseHp: 1200,
  players: [],
  history: [],
});
export const eventDigest = (event: GameEvent) =>
  createHash("sha256").update(JSON.stringify(event)).digest("hex");
export function applyEvent(
  state: GameState,
  e: GameEvent,
): { state: GameState; defeated: boolean } {
  const next = structuredClone(state);
  let defeated = false;
  let text = "";
  let player =
    e.type === "progress" || e.type === "defeat" || e.type === "configure"
      ? undefined
      : next.players.find((p) => p.id === e.playerId);
  if (
    e.type !== "progress" &&
    e.type !== "defeat" &&
    e.type !== "configure" &&
    e.type !== "class" &&
    !player
  ) {
    if (next.players.length >= 1000) throw new Error("Player capacity reached");
    const name = "name" in e ? e.name : "Unknown Hero";
    player = {
      id: e.playerId,
      name,
      heroClass: "Knight",
      xp: 0,
      level: 1,
      damage: 0,
      battleDamage: 0,
      victories: 0,
    };
    next.players.push(player);
  }
  if (e.type === "class" && !player) {
    throw new Error("Player must join before selecting a hero class");
  }
  if (e.type === "defeat" && e.stage !== state.stage)
    throw Object.assign(new Error("Defeat event targets a stale encounter"), {
      statusCode: 409,
    });
  if (e.type === "join") text = `${player!.name} joined the raid`;
  if (e.type === "chat") {
    const m = {
      "!knight": "Knight",
      "!mage": "Mage",
      "!assassin": "Assassin",
      "!paladin": "Paladin",
    } as const;
    if (e.command in m) player!.heroClass = m[e.command as keyof typeof m];
    text =
      e.command === "!stats"
        ? `${player!.name} checked their stats`
        : `${player!.name} chose ${player!.heroClass}`;
  }
  if (e.type === "class") {
    player!.heroClass = e.heroClass;
    text = `${player!.name} became a ${e.heroClass}`;
  }
  if (e.type === "attack" || e.type === "gift") {
    const multiplier =
      player!.heroClass === "Knight"
        ? 1.1
        : player!.heroClass === "Mage"
          ? 1.2
          : player!.heroClass === "Assassin"
            ? 1.15
            : 1.05;
    const damage = Math.min(next.hp, Math.floor(e.amount * multiplier));
    next.hp = Math.max(0, next.hp - damage);
    player!.damage += damage;
    player!.battleDamage += damage;
    player!.xp += Math.max(1, Math.floor(damage / 10));
    player!.level = 1 + Math.floor(player!.xp / 100);
    text = `${player!.name} dealt ${damage} damage`;
    next.history.unshift({ id: e.id, type: e.type, text, at: e.at, damage });
    if (next.hp === 0) defeat(next);
  } else if (e.type === "defeat") {
    next.hp = 0;
    text = `${next.boss} defeated by simulator`;
    next.history.unshift({ id: e.id, type: e.type, text, at: e.at });
    defeat(next);
  } else if (e.type === "progress") {
    next.players.forEach((p) => {
      p.battleDamage = 0;
    });
    advance(next);
    text = "Battle progression advanced";
    next.history.unshift({ id: e.id, type: e.type, text, at: e.at });
  } else if (e.type === "configure") {
    next.plan = e.plan;
    next.baseHp = e.baseHp;
    next.boss = next.plan[(next.stage - 1) % next.plan.length];
    next.maxHp = Math.min(5000, next.baseHp + (next.stage - 1) * 300);
    next.hp = next.maxHp;
    next.players.forEach((p) => {
      p.battleDamage = 0;
    });
    text = "Boss progression configuration saved";
    next.history.unshift({ id: e.id, type: e.type, text, at: e.at });
  } else next.history.unshift({ id: e.id, type: e.type, text, at: e.at });
  next.history = next.history.slice(0, 60);
  next.revision++;
  return { state: next, defeated };
  function defeat(s: GameState) {
    defeated = true;
    s.victories++;
    s.players.forEach((p) => {
      if (p.battleDamage > 0) {
        p.victories++;
        p.xp += 50;
        p.level = 1 + Math.floor(p.xp / 100);
      }
      p.battleDamage = 0;
    });
    advance(s);
  }
  function advance(s: GameState) {
    s.stage++;
    s.boss = s.plan[(s.stage - 1) % s.plan.length] ?? s.plan[0];
    s.maxHp = Math.min(5000, s.baseHp + (s.stage - 1) * 300);
    s.hp = s.maxHp;
  }
}
