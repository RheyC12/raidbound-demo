import { describe, expect, it } from "vitest";
import { acceptSnapshot } from "./snapshot.js";

describe("snapshot revision ordering", () => {
  it("rejects an older HTTP response after a newer socket snapshot", () => {
    expect(acceptSnapshot(12, 11)).toBe(false);
    expect(acceptSnapshot(12, 12)).toBe(true);
    expect(acceptSnapshot(12, 13)).toBe(true);
  });
});
