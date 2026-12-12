// Optional browser regression. The stub exists only for this test and closes on exit.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { execFileSync } = require("node:child_process");
async function test() {
  const out = path.resolve(".work/agent");
  fs.mkdirSync(out, { recursive: true });
  const stub = http.createServer((req, res) => {
    let raw = "";
    req.setEncoding("utf8");
    req.on("data", (d) => (raw += d));
    req.on("end", () => {
      try {
        assert.equal(req.headers.authorization, "Bearer dummy-for-test");
        const result = execFileSync(
          "python",
          [
            "-X",
            "utf8",
            "-c",
            "from fixture import completion; import sys,json; print(json.dumps(completion(json.load(sys.stdin),exercise_repairs=True)))",
          ],
          { input: raw, cwd: "tests" },
        );
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(result);
      } catch (e) {
        console.error(e);
        res.writeHead(400);
        res.end();
      }
    });
  });
  await new Promise((resolve) => stub.listen(0, "127.0.0.1", resolve));
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    p.setDefaultTimeout(30000);
    const errors = [];
    p.on("pageerror", (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    const click = (a) =>
      p
        .locator('[data-a="' + a + '"]')
        .first()
        .click();
    const shot = (name) =>
      p.screenshot({ path: path.join(out, name + ".png"), animations: "disabled" });
    const url = "http://127.0.0.1:" + (process.env.PORT || 52188);
    await p.goto(url+"/studio");
    await p.waitForSelector(".thumb");
    const unsafe = await p.request.post(url + "/api/export", { data: [] });
    assert.equal(unsafe.status(), 409);
    await shot("home");
    await click("export");
    await p.waitForSelector("#connection[open]");
    await shot("settings");
    assert.equal(await p.inputValue("#base"), "https://api.deepseek.com");
    assert.equal(await p.inputValue("#writer"), "deepseek-v4-pro");
    assert.equal(await p.inputValue("#critic"), "deepseek-flash");
    assert.ok(await p.isChecked("#vision"));
    await p.fill("#critic", "deepseek-v4-pro");
    await click("dsPreset");
    assert.equal(await p.inputValue("#critic"), "deepseek-flash");
    await p.fill("#base", "http://127.0.0.1:" + stub.address().port + "/v1");
    await p.fill("#secret", "dummy-for-test");

    await p.check("#vision");
    await click("connect");
    await p.waitForSelector("#connection[open]", { state: "hidden" });
    await click("create");
    await p.fill("#topic", "水循环");
    await p.setInputFiles("#upload", [
      "examples/水循环-观察.txt",
      "examples/水循环-路径.md",
    ]);
    await p.waitForSelector("#source1");
    await p.selectOption("#edu", "小学");
    await p.selectOption("#age", "6–11 岁");
    await click("generate");
    await p.waitForSelector("#steps .step");
    await p.waitForTimeout(1300);
    await shot("running");
    await p.click("#leaveTask");
    await p.waitForSelector("#progress[open]",{state:"hidden"});
    await click("history");
    await click("record:0");
    await p.waitForSelector('[data-a="copyReview"]');
    await shot("saved");
    const draftFile=p.waitForEvent("download");
    await click("copyReview");
    await (await draftFile).saveAs(path.join(out,"review-copy.pptx"));
    await click("close");
    await click("history");
    await click("record:0");
    await click("resumeJob");
    await p.waitForSelector('[data-a="applyDoc"]');
    assert.ok((await p.locator("details.log:not(.requestDetails)").first().textContent()).includes("缺少演讲稿"));
    await shot("result");
    await click("applyDoc");
    assert.equal(await p.locator(".thumb").count(), 4);
    await click("report");
    await shot("report");
    await p.locator(".requestDetails summary").click();
    await p.locator(".requestItem").first().scrollIntoViewIfNeeded();
    await shot("usage");
    await p.locator(".requestDetails summary").click();
    await p.waitForFunction(
      () => document.querySelector("canvas.reviewArt")?.width === 1600,
    );
    const save = async (a, file) => {
      const download = p.waitForEvent("download");
      await click(a);
      await (await download).saveAs(path.join(out, file));
    };
    await save("saveReport", "report.json");
    await click("close");
    await save("export", "protocol-test.pptx");
    const report = JSON.parse(
      fs.readFileSync(path.join(out, "report.json"), "utf8"),
    );
    assert.ok(report.report.dual && report.report.rounds.length === 2);
    assert.equal(report.report.trace.length,report.report.calls);
    assert.equal(report.report.tokens,report.report.calls*100);
    for (const phrase of ["缺少知识点", "超过 4", "补正通过", "缺少字段 notes","缺少 checks"]) {
      assert.ok(report.events.some(e => e.detail.includes(phrase)), phrase);
    }
    assert.ok(
      report.report.rounds[0][1].visualVerdict &&
        report.report.rounds[0][1].anchor,
    );
    await click("goto:1");
    await click("quick:1");
    await click("applyEdit");
    await click("export");
    await p.waitForSelector("#directive");
    await p.fill("#directive", "改进讲稿");
    await click("reviewNow");
    await p.waitForSelector('[data-a="copyReview"],[data-a="acceptDownload"]');
    if(await p.locator('[data-a="copyReview"]').count()) await click("resumeJob");
    await p.waitForSelector('[data-a="acceptDownload"]');
    await save("acceptDownload", "revised-test.pptx");
    await click("files");
    await save("backup", "project.json");
    const json = fs.readFileSync(path.join(out, "project.json"), "utf8");
    assert.ok(!json.includes("dummy-for-test") && !json.includes("ticket"));
    await p.reload();
    await p.waitForSelector(".thumb");
    await click("history");
    await click("record:0");
    await p.waitForSelector('[data-a="acceptDownload"]');
    await click("close");
    await click("export");
    await p.waitForSelector("#connection[open]");
    assert.equal(await p.locator("#secret").inputValue(), "");
    await click("closeSettings");
    await p.setViewportSize({ width: 390, height: 844 });
    await p.waitForTimeout(250);
    assert.ok(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
    console.log("Browser workflow passed");
  } finally {
    await browser.close();
    stub.close();
  }
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
