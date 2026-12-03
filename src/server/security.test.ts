import { afterEach, describe, expect, it } from "vitest";
import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { platform } from "node:os";
import { join } from "node:path";
import { loadOrCreateAdminCredential } from "./security.js";

const dirs: string[] = [];
function setup() {
  const root = mkdtempSync(join(tmpdir(), "raidbound-security-"));
  dirs.push(root);
  const data = join(root, ".data");
  mkdirSync(data);
  return { root, data, file: join(data, "admin-credential.txt") };
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe("administrator credential files", () => {
  it("creates a strong credential with private file permissions and validates it on reuse", () => {
    const { root, data, file } = setup();
    const secret = loadOrCreateAdminCredential(data, root);
    expect(secret).toMatch(/^[A-Za-z0-9_-]{43}$/);
    if (platform() !== "win32")
      expect(lstatSync(file).mode & 0o777).toBe(0o600);
    expect(loadOrCreateAdminCredential(data, root)).toBe(secret);
  });
  it("rejects empty and malformed existing credentials", () => {
    const { root, data, file } = setup();
    writeFileSync(file, "  ");
    expect(() => loadOrCreateAdminCredential(data, root)).toThrow(
      /empty or malformed/,
    );
    writeFileSync(file, "secret");
    expect(() => loadOrCreateAdminCredential(data, root)).toThrow(
      /empty or malformed/,
    );
  });
  it("rejects credentials outside .data and credential symlinks", () => {
    const { root, data, file } = setup();
    expect(() => loadOrCreateAdminCredential(root, root)).toThrow(/inside/);
    const target = join(root, "target.txt");
    writeFileSync(target, "A".repeat(43));
    try {
      symlinkSync(target, file, "file");
      expect(() => loadOrCreateAdminCredential(data, root)).toThrow(
        /regular file/,
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EPERM") throw error;
    }
  });
  it("rejects linked credential storage directories", () => {
    const { root, data } = setup();
    const outside = join(root, "outside");
    mkdirSync(outside);
    rmSync(data, { recursive: true });
    try {
      symlinkSync(outside, data, "junction");
      expect(() => loadOrCreateAdminCredential(data, root)).toThrow(
        /Linked credential storage/,
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EPERM") throw error;
    }
  });
});
