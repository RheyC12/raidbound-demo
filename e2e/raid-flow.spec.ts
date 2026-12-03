import { test, expect } from "@playwright/test";
import { readFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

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
    data: { id: "invalid", type: "defeat", at: Date.now() },
  });
  expect(denied.status()).toBe(401);
  await page.goto("/admin");
  await page.getByLabel("Local credential").fill(token);
  await page.getByRole("button", { name: "Unlock controls" }).click();
  await expect(
    page.getByText("Authenticated · server accepts local mutations"),
  ).toBeVisible();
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
