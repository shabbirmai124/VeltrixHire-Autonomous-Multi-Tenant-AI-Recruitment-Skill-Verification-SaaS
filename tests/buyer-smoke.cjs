// Run against a local production build with synthetic data only.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

async function smokeTest() {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    for (const width of [390, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      page.setDefaultTimeout(12000);
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto("http://127.0.0.1:3000/", { waitUntil: "networkidle" });
      const button = (name) => page.getByRole("button", { name, exact: true });
      const link = (name) => page.getByRole("link", { name, exact: true });
      await button("Nadia").click();
      await page.getByRole("heading", { name: "Nadia Rahman" }).waitFor();
      assert.equal(await button("Nadia").getAttribute("aria-pressed"), "true");
      if (width < 768) await button("Open navigation").click();
      await link("Pricing").click();
      await page.waitForURL("**/#pricing");
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await link("Explore live demo").click();
      await button("Arif Hasan").waitFor();
      await button("Arif Hasan").press("Enter");
      const panel = page.getByRole("dialog", { name: "Arif Hasan" });
      await panel.getByText("Technical assessment transcript", { exact: true }).waitFor();
      await page.keyboard.press("Escape");
      await panel.waitFor({ state: "hidden" });
      await button("Kanban").click();
      await page.locator('button[aria-pressed="true"]').filter({ hasText: "Kanban" }).waitFor();
      await button("Table").click();
      const pending = page.waitForEvent("download");
      await button("Export CSV").click();
      assert.equal((await pending).suggestedFilename(), "acme-cloud-demo-leaderboard.csv");
      assert.deepEqual(errors, []);
      console.log("Buyer journey passed at " + width + "px");
      await page.close();
    }
  } finally {
    await browser.close();
  }
}

smokeTest().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
