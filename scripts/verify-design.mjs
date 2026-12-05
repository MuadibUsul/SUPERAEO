import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const base = process.env.DESIGN_BASE_URL || "http://localhost:3000";
const artifacts = ".artifacts/design-review";
await mkdir(artifacts, { recursive: true });
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();
const errors = [];
page.on("pageerror", error => errors.push(error.message));
page.on("console", message => {
  if (message.type() === "error" && /hydrat/i.test(message.text())) errors.push(message.text());
});
page.setDefaultNavigationTimeout(120_000);

async function inspect(path, name, mobile = false) {
  await page.setViewportSize(mobile ? { width: 390, height: 844 } : { width: 1440, height: 1000 });
  const response = await page.goto(`${base}${path}`);
  assert.equal(response?.status(), 200, `${path}: HTTP status`);
  await page.locator("h1").first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  // Let the retained canvas initialize before capturing its first frame.
  if (await page.locator("canvas").count()) await page.waitForTimeout(1800);
  const dimensions = await page.evaluate(() => ({ width: innerWidth, content: document.documentElement.scrollWidth }));
  if (dimensions.content > dimensions.width + 1) await page.screenshot({ path: `${artifacts}/${name}-overflow.png`, caret: "initial" });
  assert.ok(dimensions.content <= dimensions.width + 1, `${path}: horizontal overflow ${JSON.stringify(dimensions)}`);
  assert.equal(errors.length, 0, errors.join("\n"));
  await page.screenshot({ path: `${artifacts}/${name}.png`, fullPage: false, caret: "initial" });
  console.log(`PASS ${name} ${path}`);
}

try {
  if (!process.env.DESIGN_ONLY_PRIVATE) {
    await inspect("/zh-CN", "home-desktop");
    assert.equal(await page.locator("main").evaluate((main) => main.closest("[lang]")?.lang), "zh-CN");
    const structured = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
    assert.equal(structured["@type"], "SoftwareApplication");
    assert.equal(structured.inLanguage, "zh-CN");
    assert.equal(await page.locator("main canvas").count(), 0, "Homepage must not hydrate a canvas");
    assert.equal(await page.locator("main .reference-vortex-graphic").count(), 1, "Text vortex renders in the masthead");
    assert.equal(await page.locator("#research-evidence .research-figure").count(), 1, "Semantic field is present in the showcase");
    const art = page.locator(".reference-vortex-pane");
    const initialArt = await art.boundingBox();
    assert.ok(initialArt && Math.abs(initialArt.x - 728) <= 2, "Desktop art begins at the reference seam");
    await page.mouse.move(1100, 490);
    const hint = page.locator(".reference-vortex-hint");
    await hint.waitFor();
    const hintBounds = await hint.boundingBox();
    assert.ok(hintBounds && hintBounds.x >= 728 && hintBounds.x + hintBounds.width <= 1440, "Vortex hint stays inside the visible pane");
    await page.evaluate(() => scrollTo({ top: innerHeight * 0.6, behavior: "instant" }));
    await page.waitForFunction(() => document.querySelector(".reference-vortex-pane").getBoundingClientRect().left < 3);
    await page.screenshot({ path: `${artifacts}/home-vortex-expanded.png` });
    await page.evaluate(() => scrollTo({ top: innerHeight * 1.7, behavior: "instant" }));
    await art.waitFor({ state: "hidden" });
    await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
    await page.getByRole("link", { name: "观看演示", exact: true }).click();
    await page.getByRole("dialog", { name: "观看演示", exact: true }).waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("dialog", { name: "观看演示", exact: true }).waitFor({ state: "hidden" });
    console.log("PASS desktop reference seam, scroll takeover, and demo dialog");
    await inspect("/zh-CN", "home-mobile", true);
    await page.getByLabel("打开菜单", { exact: true }).click();
    await page.getByRole("link", { name: "方法与信任", exact: true }).filter({ visible: true }).first().click();
    await page.waitForURL("**/zh-CN/methodology");
    await page.getByRole("link", { name: "English", exact: true }).filter({ visible: true }).click();
    await page.waitForURL("**/en/methodology");
    console.log("PASS mobile public navigation and route-preserving language switch");
    await inspect("/en", "home-en");
    const robots = await context.request.get(`${base}/robots.txt`);
    assert.ok(robots.ok(), "Public robots metadata is available");
    assert.match(await robots.text(), /Disallow: \/zh-CN\/app/);
    const sitemap = await context.request.get(`${base}/sitemap.xml`);
    assert.ok(sitemap.ok(), "Public sitemap is available");
    const sitemapXml = await sitemap.text();
    assert.doesNotMatch(sitemapXml, /\/benchmarks\/sample<|\/app\/projects<|\/admin\/users</, "Private and revocable data pages are omitted from discovery");
    if (sitemapXml.includes("<loc>")) {
      assert.match(sitemapXml, /hreflang="zh-CN"/);
      assert.match(sitemapXml, /hreflang="en"/);
    }
    console.log("PASS localized crawler metadata stays scoped to discoverable pages");
    const touch = await browser.newContext({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });
    try {
      const touchPage = await touch.newPage();
      assert.equal((await touchPage.goto(`${base}/en`))?.status(), 200);
      const mobile = await touchPage.evaluate(() => ({
        width: document.documentElement.clientWidth,
        content: document.documentElement.scrollWidth,
        minimap: document.querySelector(".site-minimap").getBoundingClientRect().right,
        guide: document.querySelector(".reference-guide").getBoundingClientRect().right,
      }));
      assert.equal(mobile.width, 390, "Mobile document uses the emulated viewport width");
      assert.ok(mobile.content <= mobile.width + 1, "Mobile document does not widen to fit overflowing content");
      assert.ok(mobile.minimap <= mobile.width && mobile.guide <= mobile.width, "Fixed controls stay in the mobile viewport");
      console.log("PASS true mobile viewport and fixed controls");
      for (const anchor of ["how-it-works", "research-workbench", "research-pricing", "research-faq"]) {
        assert.equal((await touchPage.goto(`${base}/zh-CN?${anchor}#${anchor}`))?.status(), 200);
        await touchPage.evaluate(() => document.fonts.ready);
        await touchPage.waitForFunction((id) => {
          const target = document.getElementById(id);
          return target && Math.abs(target.getBoundingClientRect().top - parseFloat(getComputedStyle(target).scrollMarginTop)) <= 2;
        }, anchor);
      }
      console.log("PASS cold mobile links to deferred research sections");
    } finally {
      await touch.close();
    }
    const noScripts = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
    try {
      const staticPage = await noScripts.newPage();
      const response = await staticPage.goto(`${base}/zh-CN`);
      assert.equal(response?.status(), 200, "Homepage works without client JavaScript");
      assert.ok(await staticPage.locator("main h1").isVisible(), "Masthead renders without JavaScript");
      assert.ok(await staticPage.locator("main .reference-vortex-graphic").isVisible(), "Vortex renders without JavaScript");
      assert.ok(await staticPage.locator("#research-evidence .research-figure figcaption").isVisible(), "Figure caption renders without JavaScript");
      await staticPage.getByText("查看代表术语", { exact: true }).click();
      assert.ok(await staticPage.locator("#research-evidence .research-figure dd").first().isVisible(), "Plot terms open without JavaScript");
      assert.ok(await staticPage.getByRole("link", { name: "开始免费审计", exact: true }).first().isVisible(), "Audit entry renders without JavaScript");
      await staticPage.locator('label[for="research-file-protocol"]').filter({ visible: true }).first().click();
      assert.ok(await staticPage.locator("#research-file-protocol").isChecked(), "Research files switch without JavaScript");
      await staticPage.locator("#research-faq summary").nth(1).click();
      assert.equal(await staticPage.locator("#research-faq details[open]").count(), 1, "FAQ opens one disclosure at a time");
      await staticPage.getByLabel("打开菜单", { exact: true }).click();
      assert.ok(await staticPage.getByRole("link", { name: "方法与信任", exact: true }).first().isVisible(), "Mobile menu works without JavaScript");
      console.log("PASS no-JavaScript homepage, sample, research files, FAQ, audit entry, and mobile menu");
    } finally {
      await noScripts.close();
    }
    for (const route of ["login", "signup", "product", "use-cases", "pricing", "methodology", "security", "privacy", "changelog", "benchmarks", "benchmarks/sample", "case-studies", "start"]) {
      await inspect(`/zh-CN/${route}`, `public-${route.replace("/", "-")}`, route === "login");
      if (route === "benchmarks/sample") {
        assert.match(await page.locator('meta[name="robots"]').getAttribute("content"), /\bnoindex\b/);
        assert.ok(await page.locator("main .research-figure").isVisible(), "The public sample page displays the labeled figure");
      }
      if (route === "login" || route === "signup") {
        assert.equal(await page.locator('form:has(input[type="password"])').getAttribute("method"), "post");
      }
    }
  }
  if (process.env.DESIGN_TEST_EMAIL && process.env.DESIGN_TEST_PASSWORD) {
    const login = await context.request.post(`${base}/api/auth/login`, { data: { email: process.env.DESIGN_TEST_EMAIL, password: process.env.DESIGN_TEST_PASSWORD, locale: "zh-CN" } });
    assert.ok(login.ok(), `Test login failed: ${login.status()}`);
    await inspect("/zh-CN/app/projects", "projects");
    assert.doesNotMatch(await page.content(), /passwordHash/, "Session credentials must stay server-side");
    const projectHref = await page.locator('a[href$="/dashboard"]').first().getAttribute("href");
    assert.ok(projectHref, "No project available for authenticated verification");
    const projectBase = projectHref.replace(/\/dashboard$/, "");
    for (const segment of ["dashboard", "semantic-nebula", "opportunities", "runs", "evidence", "proof", "reports", "settings"]) {
      await inspect(`${projectBase}/${segment}`, `project-${segment}`);
    }
    await inspect(`${projectBase}/dashboard`, "dashboard-mobile", true);
    await page.getByLabel("打开导航菜单").click();
    await page.getByRole("link", { name: "优先行动", exact: true }).filter({ visible: true }).click();
    await page.waitForURL("**/opportunities");
    console.log("PASS mobile project navigation");
    await page.setViewportSize({ width: 1440, height: 1000 });
    const action = page.locator('button[aria-haspopup="dialog"]').first();
    if (await action.count()) {
      await page.getByLabel("搜索行动").fill("no-match-7f6bd40b");
      await page.getByText("没有符合条件的行动，试试其他优先级或关键词。", { exact: true }).waitFor();
      await page.getByLabel("搜索行动").fill("");
      await action.click();
      await page.getByRole("dialog").waitFor();
      await page.screenshot({ path: `${artifacts}/action-detail.png` });
      assert.ok(await page.getByRole("dialog").evaluate(element => element.contains(document.activeElement)), "Dialog must contain keyboard focus");
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").waitFor({ state: "hidden" });
      // Radix restores focus in a queued cleanup after the dialog is removed.
      await action.and(page.locator(":focus")).waitFor({ timeout: 5_000 });
      console.log("PASS action search, details, Escape, and focus restoration");
    }
    const projectId = projectBase.split("/").at(-1);
    for (const format of ["json", "csv"]) {
      // Exercise the browser cookie jar, including secure cookies on IPv4 loopback.
      const exported = await page.evaluate(async ({ id, format }) => {
        const response = await fetch(`/api/projects/${id}/evidence?format=${format}`);
        if (!response.ok) return { status: response.status, valid: false };
        const valid = format === "json"
          ? Array.isArray((await response.json()).claims)
          : (await response.text()).startsWith('"id","type","status","grade"');
        return { status: response.status, valid };
      }, { id: projectId, format });
      assert.ok(exported.valid, `Private ${format} evidence export returned HTTP ${exported.status}`);
    }
    console.log("PASS private JSON and CSV exports");
    await inspect("/zh-CN/app/projects/new", "new-project");
    await page.getByRole("button", { name: "下一步", exact: true }).click();
    assert.ok(await page.getByRole("button", { name: "下一步", exact: true }).isDisabled(), "Required setup context gates next step");
    await page.getByLabel("品牌名称", { exact: true }).fill("Visual verification only");
    await page.getByLabel("品类 / 赛道", { exact: true }).fill("Research tools");
    await page.getByLabel("目标用户或市场", { exact: true }).fill("Research teams");
    await page.getByRole("button", { name: "下一步", exact: true }).click();
    await page.getByText("Visual verification only", { exact: true }).waitFor();
    console.log("PASS setup wizard validation and confirmation; not submitted");
    if (process.env.DESIGN_EXTENDED) {
      for (const segment of ["evidence", "runs", "reports", "proof", "opportunities", "semantic-nebula", "settings", "semantic-coverage", "question-territory", "alerts", "entity", "competitors", "keywords", "queries"]) {
        await inspect(`${projectBase}/${segment}`, `mobile-${segment}`, true);
      }
      await inspect(projectHref.replace("/zh-CN/", "/en/"), "dashboard-en");
      await inspect("/zh-CN/app/projects?q=no-match-7f6bd40b", "projects-search-empty");
      await page.getByText("没有找到匹配的项目，请换个关键词。", { exact: true }).waitFor();
      console.log("PASS project search empty state");
    }
    console.log("PASS authenticated routes; no sampling or project writes performed");
  } else console.log("SKIP authenticated routes: provide DESIGN_TEST_EMAIL and DESIGN_TEST_PASSWORD");
  if (process.env.DESIGN_ADMIN_EMAIL && process.env.DESIGN_ADMIN_PASSWORD) {
    await context.clearCookies();
    const login = await context.request.post(`${base}/api/auth/login`, { data: { email: process.env.DESIGN_ADMIN_EMAIL, password: process.env.DESIGN_ADMIN_PASSWORD, locale: "zh-CN" } });
    assert.ok(login.ok(), "Admin test login failed");
    await inspect("/zh-CN/admin", "admin-desktop");
    await inspect("/zh-CN/admin/ai-providers", "admin-ai-providers");
    const providerForms = page.locator('form:has(input[name="apiKey"])');
    assert.ok(await providerForms.count(), "Provider form is present");
    for (const form of await providerForms.all()) assert.equal(await form.getAttribute("method"), "post");
    await inspect("/zh-CN/admin/users", "admin-users-mobile", true);
    await page.getByLabel("打开导航菜单").click();
    assert.ok(await page.getByRole("link", { name: "AI Providers", exact: true }).count() || await page.locator('details a[href$="/admin/ai-providers"]').isVisible(), "Mobile admin retains provider navigation");
    console.log("PASS admin desktop and mobile navigation");
  }
} finally {
  await browser.close();
}
