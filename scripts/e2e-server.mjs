import { spawn } from "node:child_process";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  rmSync,
  realpathSync,
} from "node:fs";
import { dirname, relative, resolve, sep } from "node:path";

const root = resolve(".");
const dataRoot = resolve(root, ".data");
const testData = resolve(dataRoot, "e2e");
if (existsSync(dataRoot) && lstatSync(dataRoot).isSymbolicLink()) {
  throw new Error("Refusing to use symlinked .data directory for browser tests");
}
mkdirSync(testData, { recursive: true });
if (lstatSync(testData).isSymbolicLink()) {
  throw new Error("Refusing to use symlinked browser-test storage");
}
const realTestData = realpathSync(testData);
const relativeTestData = relative(dataRoot, realTestData);
if (
  relativeTestData === ".." ||
  relativeTestData.startsWith(`..${sep}`) ||
  dirname(realTestData) !== realpathSync(dataRoot)
) {
  throw new Error("Browser-test storage escaped the local .data directory");
}
for (const file of [
  "raidbound.sqlite",
  "raidbound.sqlite-wal",
  "raidbound.sqlite-shm",
]) {
  const target = resolve(testData, file);
  if (existsSync(target)) {
    if (lstatSync(target).isSymbolicLink()) {
      throw new Error("Refusing to delete a symlinked browser-test database");
    }
    rmSync(target);
  }
}

const child = spawn(process.execPath, ["dist-server/server.js"], {
  cwd: root,
  stdio: "inherit",
  env: { ...process.env, RAIDBOUND_DATA_DIR: ".data/e2e" },
});
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => child.kill(signal));
}
child.once("exit", (code, signal) => {
  process.exit(signal ? 1 : (code ?? 1));
});
