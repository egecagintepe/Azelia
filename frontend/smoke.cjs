// Run against a dedicated, isolated azelia simulate instance only.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 960 },
      reducedMotion: "reduce",
    });
    const errors = [];
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    page.on("pageerror", (m) => errors.push(m.message));
    const url = "http://127.0.0.1:" + process.env.SMOKE_PORT;
    const state = await (await page.request.get(url + "/api/state")).json();
    assert.equal(state.source_badge, "SIMULATED");
    assert.equal(state.privacy_mode, true);
    await page.request.post(url + "/api/observer", {
      data: { lat: 51.4779, lon: -0.0015, height: 90 },
    });
    for (let i = 0; i < 20; i++) {
      const orbit = await (await page.request.get(url + "/api/orbit")).json();
      const st = await (await page.request.get(url + "/api/state")).json();
      if (orbit.gps.length && orbit.iss && st.fix.fix_type === "3D") break;
      await page.waitForTimeout(500);
    }
    const globe = (await (await page.request.get(url + "/api/health")).json()).globe;
    await page.goto(url);
    await page.locator(".banner").waitFor();
    await page.waitForTimeout(1100);
    const offline = !(await (await page.request.get(url + "/api/orbit")).json()).gps.length;
    if (offline) {
      assert.equal(await page.locator(".sat").count(), 0);
      await page.request.post(url + "/fixture");
      await page.getByRole("button", { name: "G05 observed" }).waitFor();
      await page.waitForTimeout(1100);
    }
    fs.mkdirSync("docs/screenshots", { recursive: true });
    for (const name of [
      "Mission Control",
      "GNSS",
      "Space",
      "Blackbox",
      "Diagnostics",
      "Settings",
    ]) {
      await page.getByRole("button", { name, exact: true }).click();
      if (name !== "Mission Control") {
        await page.getByRole("heading", { name, exact: true }).waitFor();
      }
      await page.waitForTimeout(name === "Mission Control" ? 3500 : name === "Space" ? 2000 : 400);
      if (name === "Space" || name === "Mission Control") {
        if (globe) await page.locator(".cesium-viewer canvas").first().waitFor();
        else await page.locator("canvas[aria-label]").waitFor();
      }
      if (name === "GNSS")
        assert.match(await page.locator("main").innerText(), /Needs LOCAL HARDWARE/);
      assert.equal(await page.locator(".banner").count(), 1);
      await page.screenshot({
        path: "docs/screenshots/" + name.replace(" ", "-") + ".png",
        fullPage: true,
      });
      if (name === "Mission Control" && globe) {
        await page.getByRole("button", { name: "Oblique", exact: true }).click();
        await page.waitForTimeout(1500);
        await page.screenshot({ path: "docs/screenshots/Mission-Control.png", fullPage: true });
      }
      console.log(name);
      if (name === "Mission Control" && globe) {
        await page.getByRole("button", { name: "GPS View", exact: true }).click();
        await page.waitForTimeout(1500);
        await page.screenshot({ path: "docs/screenshots/Earth-View-GPS-Shell.png", fullPage: true });
        console.log("Earth-View-GPS-Shell");

        await page.getByRole("button", { name: "Focus ISS", exact: true }).click();
        await page.waitForTimeout(1500);
        await page.screenshot({ path: "docs/screenshots/Earth-View-ISS-Selected.png", fullPage: true });
        console.log("Earth-View-ISS-Selected");

        await page.getByRole("button", { name: "Descend · Sky Dome", exact: true }).click();
        await page.waitForTimeout(1200);
        await page.locator(".skydome-overlay").waitFor();
        await page.screenshot({ path: "docs/screenshots/Earth-View-SkyDome-Descend.png", fullPage: true });
        console.log("Earth-View-SkyDome-Descend");

        await page
          .locator(".skydome-overlay-bar")
          .getByRole("button", { name: "Return to orbit", exact: true })
          .click();
        await page.waitForTimeout(800);
      }
    }
    assert.equal(await page.locator(".cesium-viewer").count(), 0);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
