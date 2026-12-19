import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage({
    viewport: { width: 1370, height: 900 },
  });
  page.setDefaultTimeout(6500);
  page.on("pageerror", (e) => console.error(e));
  page.on("response", (r) => {
    if (!r.ok()) console.log(r.url(), r.status());
  });
  await page.goto(process.env.DEMO_URL || "http://127.0.0.1:5173");
  const button = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const field = (name) => page.getByLabel(name, { exact: true });
  await page.getByText("Product weekly").first().waitFor();
  await page.screenshot({ path: ".test-output/board.png" });
  await button("New meeting");
  await field("Meeting title").fill("Product strategy");
  await field("Meeting date (IST)").fill("2026-12-07");
  await field("Meeting notes").fill(
    "Neel will send the proposal by Friday at 5 PM. We discussed hiring.",
  );
  await button("Extract tasks");
  await field("Task title").waitFor();
  assert.equal(await field("Task title").inputValue(), "Send the proposal");
  assert.equal(await field("Deadline").inputValue(), "2026-12-11");
  assert.equal(
    await page.getByRole("combobox", { name: "Owner" }).inputValue(),
    "0",
  );
  await field("Task title").fill("Send revised proposal");
  await button("Confirm & assign");
  await field("Status for Send revised proposal").selectOption("Completed");
  await page.reload();
  await page.locator(".lane2").getByText("Send revised proposal").waitFor();
  await button("Add task");
  await field("Task title").fill("Shared task");
  await page.getByRole("combobox", { name: "Scope" }).selectOption("Team");
  await button("Create task");
  await page.getByText("Shared task", { exact: true }).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await button("Individual");
  assert.equal(await page.getByText("Shared task", { exact: true }).count(), 0);
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await button("New meeting");
  assert(
    await page.evaluate(
      () =>
        document.querySelector("dialog").scrollWidth <=
        document.querySelector("dialog").clientWidth,
    ),
  );
  console.log(
    "Passed review, persistence, status, manual assignment, filters and mobile layout",
  );
} finally {
  await browser.close();
}
