import { randomBytes } from "node:crypto";
import {
  closeSync,
  fstatSync,
  lstatSync,
  openSync,
  readFileSync,
  writeSync,
  constants,
} from "node:fs";
import { dirname, resolve, sep } from "node:path";
import { PORTFOLIO_ROOT } from "./project-root.js";

const credentialName = "admin-credential.txt";
const credentialPattern = /^[A-Za-z0-9_-]{43}$/;

function checkedCredential(path: string) {
  const before = lstatSync(path);
  if (!before.isFile() || before.isSymbolicLink() || before.nlink !== 1)
    throw new Error(
      "Administrator credential must be an unlinked regular file",
    );
  const noFollow = constants.O_NOFOLLOW ?? 0;
  const fd = openSync(path, constants.O_RDONLY | noFollow);
  try {
    const opened = fstatSync(fd);
    if (
      !opened.isFile() ||
      opened.nlink !== 1 ||
      opened.dev !== before.dev ||
      opened.ino !== before.ino
    )
      throw new Error("Administrator credential changed while opening");
    const value = readFileSync(fd, "utf8").trim();
    if (!credentialPattern.test(value))
      throw new Error("Administrator credential is empty or malformed");
    return value;
  } finally {
    closeSync(fd);
  }
}

export function loadOrCreateAdminCredential(
  dataDir: string,
  projectRoot = PORTFOLIO_ROOT,
) {
  const expectedRoot = resolve(projectRoot, ".data");
  const dir = resolve(dataDir);
  if (
    dir !== expectedRoot &&
    !dir.startsWith(`${expectedRoot}/`) &&
    !dir.startsWith(`${expectedRoot}\\`)
  )
    throw new Error(
      "Credential storage must be inside the portfolio .data directory",
    );
  for (
    let current = dir;
    current === expectedRoot || current.startsWith(`${expectedRoot}${sep}`);
    current = dirname(current)
  ) {
    const stat = lstatSync(current);
    if (stat.isSymbolicLink() || !stat.isDirectory())
      throw new Error("Linked credential storage directories are not allowed");
    if (current === expectedRoot) break;
  }
  const path = resolve(dir, credentialName);
  try {
    return checkedCredential(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  const value = randomBytes(32).toString("base64url");
  const fd = openSync(
    path,
    constants.O_WRONLY |
      constants.O_CREAT |
      constants.O_EXCL |
      (constants.O_NOFOLLOW ?? 0),
    0o600,
  );
  try {
    writeSync(fd, value);
  } finally {
    closeSync(fd);
  }
  return checkedCredential(path);
}
