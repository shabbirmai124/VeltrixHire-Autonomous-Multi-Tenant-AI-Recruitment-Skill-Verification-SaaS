const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const { resolve } = require("node:path");

async function run() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN,
    channel: process.env.CHROME_BIN ? undefined : "chrome",
  });
  try {
    for (const width of [360, 1280]) {
      const page = await browser.newPage({ viewport: { width, height: 840 } });
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.setDefaultTimeout(6000);
      const button = (name) => page.getByRole("button", { name, exact: true });
      const field = (name) => page.getByLabel(name, { exact: true });
      const fit = async () =>
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          true,
        );
      await page.goto(
        process.env.TEST_ORIGIN ||
          pathToFileURL(resolve("dist/index.html")).href,
      );
      await button("Explore sample workspace").click();
      await page.getByText("Arif Hasan", { exact: false }).first().waitFor();
      await fit();
      if (process.env.CAPTURE)
        await page.screenshot({ path: process.env.CAPTURE + width + ".png" });
      await field("Compare Arif Hasan").check();
      await field("Compare Nadia Rahman").check();
      await page.getByText("Candidate comparison").waitFor();
      await button("Exit demo").click();
      await field("Workspace name").fill("Offline test");
      for (const label of ["Passphrase", "Confirm passphrase"])
        await field(label).fill("standalone-test-only");
      await button("Create workspace").click();
      await button("New role").click();
      await field("Role title").fill("Senior engineer");
      await button("Save role").click();
      await button("Add candidate").click();
      await field("Name").fill("Private sample");
      await field("Résumé · 40%").fill("80");
      await field("Technical · 60%").fill("90");
      await field("Interview notes").fill("Interview example");
      await button("Save candidate").click();
      await page.getByText("86.0").waitFor();
      await fit();
      assert.equal(
        await page.evaluate(() =>
          JSON.stringify(localStorage).includes("Private sample"),
        ),
        false,
      );
      await button("Lock").click();
      await page.reload();
      await field("Passphrase").fill("wrong-passphrase");
      await button("Unlock").click();
      await page.getByRole("alert").waitFor();
      await field("Passphrase").fill("standalone-test-only");
      await button("Unlock").click();
      await page.getByText("86.0").waitFor();
      await page.getByText("Private sample").click();
      assert.equal(
        await page
          .getByRole("textbox", { name: "Interview notes" })
          .inputValue(),
        "Interview example",
      );
      await button("Remove candidate").click();
      await button("Confirm removal").click();
      await page.getByText("No applicants here yet.").waitFor();
      assert.deepEqual(errors, []);
      await page.close();
      console.log("Offline workspace passed at " + width + "px");
    }
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
