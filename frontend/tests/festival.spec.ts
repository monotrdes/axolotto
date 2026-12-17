import { test, expect } from "@playwright/test";

test("demo sin cuenta, error, cierre y repetición", async ({page}) => {
  await page.setViewportSize({width:360,height:800});
  const calls:string[]=[];
  page.on("request", req=>{ if(req.url().includes("/api/v1/")) calls.push(req.url()); });
  await page.goto("/");
  await page.getByRole("link",{name:"Probar una ronda"}).click();
  const cards=page.locator(".af-hand button");
  await cards.first().click();
  await expect(page.getByText(/Esa todavía/)).toBeVisible();
  for(const i of [1,0,3,2]) await cards.nth(i).click();
  await page.getByRole("button",{name:"¡Buenas!"}).click();
  await expect(page.getByText("¡Ganaste tu ronda!")).toBeVisible();
  await page.getByText("Otra ronda").click();
  await expect(cards.first()).toBeEnabled();
  await page.getByRole("button",{name:/Templo Lunar/}).click();
  await expect(page.getByText(/Enfrenta al Maestro/)).toBeVisible();
  expect(calls).toEqual([]);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});
