import { test, expect } from "@playwright/test";
import { readFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve, join, relative } from "node:path";
import { createServer } from "vite";
import { io } from "socket.io-client";

test("admin raid flow publishes authoritative snapshots and reconnect state", async ({
  page,
  context,
}) => {
  const token = readFileSync(
    resolve(".data/e2e/admin-credential.txt"),
    "utf8",
  ).trim();
  const heroName = `DemoHero-${Date.now()}`;
  const overlay = await context.newPage();
  const pageErrors: string[] = [];
  overlay.on("pageerror", (error) => pageErrors.push(error.message));
  await overlay.goto("/");
  await expect(overlay.getByText("COOPERATIVE BOSS RAID")).toBeVisible();
  const denied = await overlay.request.post("/api/events", {
    data: { id: "invalid", type: "defeat", stage: 1, at: Date.now() },
  });
  expect(denied.status()).toBe(401);
  await page.goto("/admin");
  await page.getByLabel("Local credential").fill(token);
  await page.getByRole("button", { name: "Unlock controls" }).click();
  await expect(page.locator(".success")).toBeVisible();
  await page.getByLabel("Hero name").fill(heroName);
  await page.getByRole("button", { name: "Summon player" }).click();
  await expect(
    overlay.getByText(heroName, { exact: true }).first(),
  ).toBeVisible();
  await page.getByRole("button", { name: "Mage", exact: true }).click();
  await page.getByRole("button", { name: "Attack 30", exact: true }).click();
  await expect(overlay.getByText(`${heroName} dealt 36 damage`)).toBeVisible();
  const before = await overlay.request.get("/api/state").then((r) => r.json());
  await page.getByRole("button", { name: "Replay same event" }).click();
  await expect(page.getByText(/Duplicate safely ignored/)).toBeVisible();
  const after = await overlay.request.get("/api/state").then((r) => r.json());
  expect(after.revision).toBe(before.revision);
  expect(
    after.players.find((p: { name: string }) => p.name === heroName).damage,
  ).toBe(36);
  await page.getByRole("button", { name: "Use alternate boss plan" }).click();
  await expect
    .poll(
      async () =>
        (await overlay.request.get("/api/state").then((r) => r.json())).plan[0],
    )
    .toBe("The Hollow Queen");
  await page.getByRole("button", { name: "Attack 10", exact: true }).click();
  const wins = after.victories;
  await page.getByRole("button", { name: "Defeat boss" }).click();
  await expect
    .poll(
      async () =>
        (await overlay.request.get("/api/state").then((r) => r.json()))
          .victories,
    )
    .toBe(wins + 1);
  const finalState = await overlay.request
    .get("/api/state")
    .then((r) => r.json());
  expect(
    finalState.players.find((p: { name: string }) => p.name === heroName)
      .victories,
  ).toBe(1);
  await overlay.reload();
  await expect(overlay.getByText(finalState.boss)).toBeVisible();
  await expect(
    overlay.getByText(heroName, { exact: true }).first(),
  ).toBeVisible();
  await expect(overlay.getByText(/RAID VICTORY/)).toBeVisible();
  expect(pageErrors).toEqual([]);
  await expect
    .poll(async () =>
      overlay.locator(".scene canvas").evaluate((canvas) => {
        const c = canvas as HTMLCanvasElement;
        return (
          c.getContext("2d")?.getImageData(c.width / 2, c.height / 2, 1, 1)
            .data[3] ?? 0
        );
      }),
    )
    .toBeGreaterThan(0);
  mkdirSync("docs/screenshots", { recursive: true });
  await page.screenshot({ path: "docs/screenshots/admin.png", fullPage: true });
  await overlay.screenshot({
    path: "docs/screenshots/overlay.png",
    fullPage: true,
  });
  await overlay.close();
});

test("socket enforces origin, ignores mutation attempts, and resynchronizes on reconnect", async ({
  request,
}) => {
  const badOrigin = io("http://127.0.0.1:3001", {
    transports: ["websocket"],
    extraHeaders: { Origin: "https://attacker.invalid" },
    reconnection: false,
    timeout: 3000,
  });
  const rejected = await new Promise<boolean>((resolvePromise) => {
    badOrigin.once("connect_error", () => resolvePromise(true));
    badOrigin.once("connect", () => resolvePromise(false));
  });
  badOrigin.close();
  expect(rejected).toBe(true);

  const badHost = io("http://127.0.0.1:3001", {
    transports: ["websocket"],
    extraHeaders: {
      Host: "attacker.invalid",
      Origin: "http://127.0.0.1:3001",
    },
    reconnection: false,
    timeout: 3000,
  });
  const hostRejected = await new Promise<boolean>((resolvePromise) => {
    badHost.once("connect_error", () => resolvePromise(true));
    badHost.once("connect", () => resolvePromise(false));
  });
  badHost.close();
  expect(hostRejected).toBe(true);

  const connect = () =>
    io("http://127.0.0.1:3001", {
      transports: ["websocket"],
      extraHeaders: { Origin: "http://127.0.0.1:3001" },
      reconnection: false,
      timeout: 3000,
    });
  const socket = connect();
  const initial = await new Promise<any>((resolvePromise, reject) => {
    socket.once("state", resolvePromise);
    socket.once("connect_error", reject);
  });
  socket.emit("game:mutation", { type: "defeat", stage: initial.stage });
  socket.disconnect();
  const token = readFileSync(
    resolve(".data/e2e/admin-credential.txt"),
    "utf8",
  ).trim();
  const changed = await request.post("/api/events", {
    headers: { authorization: `Bearer ${token}` },
    data: {
      id: crypto.randomUUID(),
      type: "join",
      playerId: `reconnect-${crypto.randomUUID()}`,
      name: "Reconnect Check",
      at: Date.now(),
    },
  });
  expect(changed.ok()).toBe(true);
  const authoritative = await request.get("/api/state").then((r) => r.json());
  expect(authoritative.revision).toBeGreaterThan(initial.revision);
  const next = connect();
  const reconnected = await new Promise<any>((resolvePromise, reject) => {
    next.once("state", resolvePromise);
    next.once("connect_error", reject);
  });
  expect(reconnected.revision).toBe(authoritative.revision);
  next.close();
});

test("Vite denies runtime credentials, databases, and SQLite sidecars over HTTP and /@fs", async () => {
  const dataDir = resolve(".data/e2e");
  mkdirSync(dataDir, { recursive: true });
  const contents = "PRIVATE_PUBLICATION_CHECK_7f4c9c";
  const files = [
    join(dataDir, "verify-admin-credential.txt"),
    join(dataDir, "verify.sqlite"),
    join(dataDir, "verify.sqlite-wal"),
    join(dataDir, "verify.sqlite-shm"),
    resolve(".env.publication-check"),
  ];
  files.forEach((file) => writeFileSync(file, contents));
  const vite = await createServer({
    configFile: resolve("vite.config.ts"),
    server: { host: "127.0.0.1", port: 0, strictPort: false },
  });
  try {
    await vite.listen();
    const address = vite.httpServer?.address();
    if (!address || typeof address === "string")
      throw new Error("Vite did not bind a TCP port");
    const origin = `http://127.0.0.1:${address.port}`;
    for (const file of files) {
      const relativePath = `/${relative(resolve("."), file).replace(/\\/g, "/")}`;
      const fsPath = `/@fs/${file.replace(/\\/g, "/")}`;
      for (const route of [relativePath, fsPath]) {
        const response = await fetch(`${origin}${route}`);
        const body = await response.text();
        expect(
          response.status,
          `${route} should be denied`,
        ).toBeGreaterThanOrEqual(400);
        expect(body).not.toContain(contents);
      }
    }
  } finally {
    await vite.close();
    files.forEach((file) => rmSync(file, { force: true }));
  }
});
