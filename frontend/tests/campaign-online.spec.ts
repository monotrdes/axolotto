import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

if (process.env.PLAYWRIGHT_BASE_URL) test.use({ baseURL: process.env.PLAYWRIGHT_BASE_URL });

if (process.env.PLAYWRIGHT_CHANNEL) test.use({ channel: process.env.PLAYWRIGHT_CHANNEL, video: "off" });

const bootstrap = JSON.parse(readFileSync(resolve("../godot-client/tests/fixtures/bootstrap.json"), "utf8"));
bootstrap.profile.profile_complete = true;

test("Online is integrated into the campaign and uses a shareable guest link", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 720 });
  await page.addInitScript(() => {
    localStorage.setItem("axolotto-beta-account", JSON.stringify({ access_token: "axo_beta_test", account_id: "test" }));
    Object.defineProperty(navigator, "share", { value: async ({ url }: ShareData) => {
      sessionStorage.setItem("test-share-url", url ?? "");
    } });
  });
  const room = {
    code: "AXO12345", round: 1, status: "waiting", me: "host", host: "host",
    players: [{ id: "host", name: "Ana", ready: false, wins: 0, board_count: 0 }],
    boards: [], called: [], winners: [], pattern: "line", pocito: 5, interval_ms: 3500,
  };
  await page.route("**/api/v1/**", async route => {
    const headers = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "GET,POST,OPTIONS" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/capability")) return route.fulfill({ headers, json: { enabled: true, catalog: [] } });
    if (path.endsWith("/bootstrap")) return route.fulfill({ headers, json: bootstrap });
    if (path.endsWith("/friends")) return route.fulfill({ headers, json: { code: "abc", friends: [], pending: [], invites: [] } });
    if (path.includes("/online/rooms")) return route.fulfill({ headers, json: room });
    return route.fulfill({ headers, status: 404, json: {} });
  });

  await page.goto("/play/campaign");
  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await nav.getByRole("button", { name: "Online" }).click();
  await expect(nav.getByRole("button", { name: "Online" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "Lotería online" })).toBeVisible();
  await expect(page.getByText("Axolotto · Festival Lunar")).toBeVisible();
  await expect(page).toHaveURL(/\/play\/campaign$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  await page.getByLabel("Tu nombre").fill("Ana");
  await page.getByRole("button", { name: "Crear mesa" }).click();
  await page.getByRole("button", { name: "Compartir invitación" }).click();
  const shared = await page.evaluate(() => sessionStorage.getItem("test-share-url"));
  expect(new URL(shared!).pathname).toBe("/play/campaign/online");
  expect(new URL(shared!).searchParams.get("mesa")).toBe(room.code);
  await nav.getByRole("button", { name: "Mapa" }).click();
  await expect(nav.getByRole("button", { name: "Mapa" })).toHaveAttribute("aria-current", "page");
});
