import { describe, it, expect } from "vitest";
import { applyEvent, eventSchema, initialState } from "./domain.js";
const ev = (o: Record<string, unknown>) => ({
  id: crypto.randomUUID(),
  at: Date.now(),
  ...o,
});
describe("authoritative event rules", () => {
  it("validates strict synthetic events and rejects malformed payloads", () => {
    expect(
      eventSchema.safeParse(
        ev({ type: "attack", playerId: "p1", name: "Ember", amount: 10 }),
      ).success,
    ).toBe(true);
    expect(
      eventSchema.safeParse({
        ...ev({ type: "attack", playerId: "p1", name: "<script>", amount: 10 }),
        ignored: true,
      }).success,
    ).toBe(false);
    expect(
      eventSchema.safeParse(
        ev({ type: "attack", playerId: "p1", name: "E", amount: 0 }),
      ).success,
    ).toBe(false);
  });
  it("selects all four classes and applies server-side multipliers", () => {
    let s = initialState();
    for (const heroClass of [
      "Knight",
      "Mage",
      "Assassin",
      "Paladin",
    ] as const) {
      const join = eventSchema.parse(
        ev({ type: "join", playerId: heroClass, name: heroClass }),
      );
      s = applyEvent(s, join).state;
      const selection = eventSchema.parse(
        ev({ type: "class", playerId: heroClass, heroClass }),
      );
      s = applyEvent(s, selection).state;
    }
    const attack = eventSchema.parse(
      ev({ type: "attack", playerId: "Mage", name: "Mage", amount: 100 }),
    );
    s = applyEvent(s, attack).state;
    expect(s.hp).toBe(1080);
    expect(s.players.find((p) => p.id === "Mage")?.damage).toBe(120);
    expect(s.players.find((p) => p.id === "Mage")?.xp).toBe(12);
  });
  it("rejects hero selection until the player has joined", () => {
    const selection = eventSchema.parse(
      ev({ type: "class", playerId: "missing", heroClass: "Mage" }),
    );
    expect(() => applyEvent(initialState(), selection)).toThrow(
      /must join before selecting/,
    );
  });
  it("keeps late arrivals in receipt order and never moves time backwards", () => {
    let s = initialState();
    const later = eventSchema.parse({
      id: crypto.randomUUID(),
      type: "join",
      playerId: "p",
      name: "Ember",
      at: 200,
    });
    const older = eventSchema.parse({
      id: crypto.randomUUID(),
      type: "chat",
      playerId: "p",
      name: "Ember",
      command: "!mage",
      at: 100,
    });
    s = applyEvent(s, later).state;
    s = applyEvent(s, older).state;
    expect(s.revision).toBe(2);
    expect(s.players[0].heroClass).toBe("Mage");
    expect(s.history[0].at).toBe(100);
  });
  it("awards one shared victory and caps boss health at zero", () => {
    let s = initialState();
    s = applyEvent(
      s,
      eventSchema.parse(ev({ type: "join", playerId: "p", name: "Ember" })),
    ).state;
    s = applyEvent(
      s,
      eventSchema.parse(
        ev({ type: "attack", playerId: "p", name: "Ember", amount: 5000 }),
      ),
    ).state;
    expect(s.hp).toBe(s.maxHp);
    expect(s.hp).toBeGreaterThan(0);
    expect(s.victories).toBe(1);
    expect(s.players[0].victories).toBe(1);
    expect(s.players[0].battleDamage).toBe(0);
  });
  it("supports the explicit server-processed defeat event and progression control", () => {
    let s = applyEvent(
      initialState(),
      eventSchema.parse(ev({ type: "defeat" })),
    ).state;
    expect(s.stage).toBe(2);
    expect(s.victories).toBe(1);
    s = applyEvent(s, eventSchema.parse(ev({ type: "progress" }))).state;
    expect(s.stage).toBe(3);
    expect(s.victories).toBe(1);
  });
  it("persists a validated alternate boss plan and base health progression", () => {
    const configured = eventSchema.parse(
      ev({
        type: "configure",
        plan: ["The Hollow Queen", "The Starved Colossus"],
        baseHp: 1800,
      }),
    );
    let s = applyEvent(initialState(), configured).state;
    expect(s.boss).toBe("The Hollow Queen");
    expect(s.hp).toBe(1800);
    s = applyEvent(s, eventSchema.parse(ev({ type: "defeat" }))).state;
    expect(s.boss).toBe("The Starved Colossus");
    expect(s.hp).toBe(2100);
  });
});
