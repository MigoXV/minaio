#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
// Destructive flows below are confined to a named isolated instance and test-owned resources.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
async function choose(trigger, label) {
  await trigger.click();
  await trigger
    .page()
    .getByRole("option", { name: label, exact: true })
    .click();
}

const repo = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const require = createRequire(
  path.join(repo, "console/web-app/package.json"),
);
const { chromium, expect } = require("@playwright/test"),
  { Client } = require("minio");
const base = process.argv[2] || "http://127.0.0.1:19201";
const s3 = new URL(process.env.MINIO_TEST_S3 || "http://127.0.0.1:19100");
if (
  s3.hostname !== "127.0.0.1" ||
  !["19100", "19200"].includes(s3.port) ||
  new URL(base).hostname !== "127.0.0.1" ||
  !["19101", "19201"].includes(new URL(base).port)
)
  throw new Error("Only the isolated Console is permitted");
const env = Object.fromEntries(
  fs
    .readFileSync(
      process.env.MINIO_TEST_ENV ||
        path.join(repo, ".local/design-sync-test/env"),
      "utf8",
    )
    .split("\n")
    .filter((x) => x && !x.startsWith("#"))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i), l.slice(i + 1)];
    }),
);
const client = new Client({
  endPoint: s3.hostname,
  port: Number(s3.port),
  useSSL: false,
  accessKey: env.MINIO_ROOT_USER,
  secretKey: env.MINIO_ROOT_PASSWORD,
});
const suffix = Date.now().toString(36),
  bucket = "v2-acceptance-" + suffix,
  user = "v2-user-" + suffix,
  group = "v2-group-" + suffix,
  policy = "v2-policy-" + suffix,
  createdBuckets = [];
const output = path.join(repo, ".local/figma-v2/acceptance");
fs.mkdirSync(output, { recursive: true });
const cache = path.join(os.homedir(), ".cache/ms-playwright"),
  exe = fs
    .readdirSync(cache)
    .filter((x) => /^chromium-\d+$/.test(x))
    .sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]))
    .map((x) => path.join(cache, x, "chrome-linux64/chrome"))
    .find((x) => fs.existsSync(x));
const browser = await chromium.launch({ headless: true, executablePath: exe }),
  context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    permissions: ["clipboard-read", "clipboard-write"],
  }),
  page = await context.newPage();
const errors = [],
  shots = [],
  checks = [];
page.on("pageerror", (e) => errors.push(e.message));
page.setDefaultTimeout(15000);
const pass = (name) => {
  checks.push(name);
  console.log("PASS " + name);
};
const shot = async (name) => {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: path.join(output, name + ".png"),
    fullPage: true,
  });
  shots.push(name);
};
const button = (name, root = page) =>
    root.getByRole("button", { name, exact: true }),
  dialog = () => page.locator(".mi-dialog:not(:has(.mina-detail))");
const close = async () => {
  await button("关闭窗口", dialog()).click();
  await expect(dialog()).toHaveCount(0);
};
const api = async (url, method = "GET", data) => {
  const r = await context.request.fetch(base + "/api/v1/manage" + url, {
    method,
    data,
    headers: { Origin: base },
  });
  if (!r.ok())
    throw new Error(url + ": " + r.status() + " " + (await r.text()));
  return r.json().catch(() => ({}));
};
const goto = async (url) => {
  await page.goto(base + url, { waitUntil: "networkidle" });
};
const row = (text) =>
  page.getByRole("row").filter({ has: page.getByText(text, { exact: true }) });
const nav = page.getByRole("navigation", { name: "主导航" });
const bar = page.locator(".v2-console > .mi-topbar");
const more = button("更多", bar);
const access = button("访问管理", nav);
const menuItem = (name, root = page) =>
  root.getByRole("menuitem", { name: new RegExp("^" + name + "( 当前)?$") });
const menuLink = (name) =>
  ["存储桶", "系统管理"].includes(name)
    ? nav.getByRole("link", { name, exact: true })
    : menuItem(name);
const openAppearance = async () => {
  await more.click();
  await menuItem("外观设置").click();
};
const checkFavicon = async (target, theme) => {
  const icon = target.locator('head link[rel="icon"]');
  await expect(icon).toHaveCount(1);
  const asset = `favicon-${theme}.svg`;
  // CRA uses a root-relative public URL in development and a relative one
  // in the embedded build. Verify the actual themed asset in both modes.
  await expect
    .poll(async () => new URL(await icon.getAttribute("href"), base + "/").href)
    .toBe(new URL(`./brand/${asset}?v=2`, base + "/").href);
  await expect(icon).toHaveAttribute("sizes", "16x16");
  const response = await target.request.get(
    new URL(await icon.getAttribute("href"), base + "/").href,
  );
  assert.ok(response.ok());
  assert.match(response.headers()["content-type"], /^image\/svg\+xml\b/);
  assert.deepEqual(
    await response.body(),
    fs.readFileSync(path.join(repo, "console/web-app/public/brand", asset)),
  );
};
const checkBrand = async (theme) => {
  const brand = page.locator(".v2-project-brand:visible");
  await expect(brand).toHaveText("MinaIO");
  await expect(page).toHaveTitle("MinaIO Console");
  const mark = brand.locator("img");
  await expect(mark).toHaveAttribute(
    "src",
    new RegExp(`/nav-${theme}\\.[\\w]+\\.svg$`),
  );
  await expect
    .poll(() => mark.evaluate((img) => img.naturalWidth))
    .toBeGreaterThan(0);
  assert.deepEqual(
    await brand.evaluate((node) => {
      const { width, height } = node
        .querySelector("img")
        .getBoundingClientRect();
      const { columnGap, fontSize, fontWeight } = getComputedStyle(node);
      return [width, height, columnGap, fontSize, fontWeight];
    }),
    [24, 24, "8px", "20px", "600"],
  );
  await checkFavicon(page, theme);
};
const checkWorkspace = async (active) => {
  const viewport = page.viewportSize();
  const workspace = page.locator(".v2-workspace");
  const header = page.locator(
    ".v2-workspace-content:not([inert]) .v2-page:visible > :is(.v2-page-header,.v2-object-address), .v2-workspace-content:not([inert]) .mina-heading, .mina-appearance .mina-heading",
  );
  if (active === "更多")
    await expect(more).toHaveAttribute("aria-current", "true");
  else await expect(nav.locator("[aria-current]")).toHaveText(active);
  assert.equal((await bar.boundingBox()).height, 64);
  assert.equal((await workspace.boundingBox()).y, 64);
  const objects = page.locator(
    ".v2-workspace-content:not([inert]) .v2-browser:visible",
  );
  const limit = (await objects.count())
    ? (await objects.getAttribute("class")).includes("v2-with-details")
      ? 1152
      : 1024
    : viewport.width;
  const mina = await page
    .locator(".v2-workspace-content:not([inert]) .mina-page, .mina-appearance")
    .count();
  const width = mina
    ? Math.min(1552, viewport.width) - 2 * Math.min(48, viewport.width * 0.03)
    : Math.min(limit, viewport.width - 64);
  await expect
    .poll(async () => {
      const bounds = await header.boundingBox();
      return [Math.round(bounds.x), Math.round(bounds.width)];
    })
    .toEqual([Math.round((viewport.width - width) / 2), Math.round(width)]);
  assert.equal(
    await workspace.evaluate((node) => node.scrollWidth - node.clientWidth),
    0,
  );
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    viewport.width,
  );
};
const compactViewport = { width: 1280, height: 720 };
const desktopViewport = { width: 1440, height: 900 };
const setTheme = async (theme) => {
  await openAppearance();
  await page
    .getByRole("button", {
      name: new RegExp(
        "^" + (theme === "abyssus" ? "深色 · 苍渊" : "浅色 · 白垣"),
      ),
    })
    .click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
  await page.keyboard.press("Escape");
  await expect(page.locator(".mina-appearance")).toHaveCount(0);
};
const checkQuietPrefix = async () => {
  const prefixes = ["filled/", "empty/", "failed/"];
  for (const [theme, viewport] of [
    ["vallum", compactViewport],
    ["abyssus", { width: 390, height: 844 }],
  ]) {
    const quietContext = await browser.newContext({
      viewport,
      storageState: await context.storageState(),
    });
    try {
      const quiet = await quietContext.newPage();
      const pending = new Map();
      const send = (socket, payload) =>
        socket.send(JSON.stringify({ request_id: 1, ...payload }));
      await quiet.addInitScript(
        (theme) => localStorage.setItem("minio-appearance", theme),
        theme,
      );
      await quiet.routeWebSocket("**/ws/objectManager", (socket) => {
        socket.onMessage((event) => {
          const { prefix } = JSON.parse(String(event));
          if (prefix) pending.set(prefix, socket);
          else {
            send(socket, {
              data: prefixes.map((name) => ({ name })),
              request_end: true,
            });
          }
        });
      });
      await quiet.goto(base + "/browser/" + encodeURIComponent(bucket));
      const records = quiet.locator(".v2-file-records");
      const bounds = () =>
        Promise.all([
          quiet.locator(".v2-object-address").boundingBox(),
          quiet.locator(".v2-files thead").boundingBox(),
          quiet.locator(".v2-table-caption").boundingBox(),
        ]);
      const blank = async () => {
        await expect(records).toHaveAttribute("aria-busy", "true");
        await expect(records.getByRole("row")).toHaveCount(0);
        await expect(quiet.locator(".v2-file-statistics")).toHaveCSS(
          "visibility",
          "hidden",
        );
        await expect(
          quiet.getByText(/正在读取对象|正在加载|此路径暂无对象/),
        ).toHaveCount(0);
      };
      for (const prefix of prefixes) {
        const folder = button(prefix, quiet);
        await expect(folder).toBeVisible();
        const initial = await bounds();
        await folder.click();
        await expect.poll(() => pending.has(prefix)).toBe(true);
        await blank();
        assert.deepEqual(await bounds(), initial);
        const socket = pending.get(prefix);

        if (prefix === "filled/") {
          send(socket, { data: [{ name: prefix + "first.txt", size: 10 }] });
          await quiet.evaluate(
            () =>
              new Promise((resolve) => {
                requestAnimationFrame(() => requestAnimationFrame(resolve));
              }),
          );
          await blank();
          send(socket, {
            data: [{ name: prefix + "second.txt", size: 20 }],
            request_end: true,
          });
          await expect(records.getByRole("row")).toHaveCount(2);
          await expect(button("first.txt", quiet)).toBeVisible();
          assert.deepEqual(await bounds(), initial);
        } else if (prefix === "empty/") {
          send(socket, { request_end: true });
          await expect(
            quiet.getByText("此路径暂无对象", { exact: true }),
          ).toBeVisible();
          assert.deepEqual(await bounds(), initial);
        } else {
          send(socket, {
            error: { Code: 500, APIError: { message: "测试读取失败" } },
          });
          await expect(
            quiet.getByRole("heading", { name: "对象读取失败" }),
          ).toBeVisible();
        }
        await quiet.goBack();
      }
    } finally {
      await quietContext.close();
    }
  }
  pass("白垣桌面和苍渊移动前缀静默切换、分批结果、空目录及读取失败");
};
const checkStorageOverview = async () => {
  const storage = page.getByRole("region", { name: "磁盘容量" });
  await goto("/manage/overview");
  const overview = await api("/overview");
  assert.equal(overview.storageNodes.length, 1);
  const [drive] = overview.storageNodes[0].drives;
  const percent = (drive.capacity.usedBytes / drive.capacity.totalBytes) * 100;
  const metrics = page.locator(".v2-overview-metrics");
  const clock = page.locator(".v2-management-overview time");
  const row = storage.getByRole("listitem");
  const chart = row.locator(".mc-distribution");
  await expect(metrics.locator("strong").first()).toHaveText(
    percent >= 80 ? "需关注" : "在线",
  );
  if (percent >= 80)
    await expect(
      row.getByText(percent >= 90 ? "接近满盘" : "余量偏低"),
    ).toBeVisible();
  await expect(
    metrics.getByRole("link", { name: "浏览存储桶" }),
  ).toHaveAttribute("href", "/browser");
  await expect(clock).toBeVisible();
  await button("复制路径", storage).click();
  await expect(button("已复制", storage)).toBeVisible();
  assert.equal(
    await page.evaluate(() => navigator.clipboard.readText()),
    drive.path,
  );
  for (const theme of ["vallum", "abyssus"]) {
    await setTheme(theme);
    for (const viewport of [
      desktopViewport,
      compactViewport,
      { width: 1920, height: 1080 },
      { width: 2048, height: 1006 },
      { width: 768, height: 1024 },
      { width: 390, height: 844 },
      { width: 390, height: 640 },
      { width: 320, height: 600 },
    ]) {
      await page.setViewportSize(viewport);
      const { width, height } = viewport;
      await expect(row.getByText(drive.path, { exact: true })).toBeVisible();
      await expect(row.locator(".v2-drive-heading strong")).toHaveText(
        percent.toFixed(1) + "%",
      );
      await expect(chart).toBeVisible();
      await expect(chart).toContainText("已用");
      await expect(chart).toContainText("可用");
      await expect(chart).toContainText("总计");
      assert.equal(
        await metrics.evaluate(
          (el) => getComputedStyle(el).gridTemplateColumns.split(" ").length,
        ),
        width > 1100 ? 4 : width > 700 ? 2 : 1,
      );
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth),
        width,
      );
      assert.equal(
        await storage.evaluate((el) => el.scrollWidth - el.clientWidth),
        0,
      );
      assert.equal(
        await row.evaluate((el) => getComputedStyle(el, "::before").content),
        "none",
      );
      await page.locator(".mina-heading").scrollIntoViewIfNeeded();
      await shot("drive-capacity-" + theme + "-" + width + "x" + height);
      // A real capacity warning adds a banner above the metrics. The drive
      // details remain fully reachable by scrolling on these instances.
      if (width <= 700 || percent >= 80) {
        await row.scrollIntoViewIfNeeded();
      }
      await expect(row).toBeInViewport({ ratio: 0.98 });
      if (width <= 700)
        await shot("drive-path-" + theme + "-" + width + "x" + height);
    }
    await page.setViewportSize(desktopViewport);
  }

  const gib = 1024 ** 3;
  const online = (path, used) => ({
    path,
    state: "online",
    capacity: {
      totalBytes: 100 * gib,
      usedBytes: used * gib,
      availableBytes: (100 - used) * gib,
    },
  });
  const unavailable = (path, state) => ({ path, state, capacity: null });
  const storageNodes = [
    {
      endpoint: "node-1:9000",
      state: "online",
      version: "v1",
      uptimeSeconds: 3600,
      drives: [
        online("/empty", 0),
        online("/below", 79),
        online("/" + "storage".repeat(30), 60),
      ],
    },
    {
      endpoint: "node-3:9000",
      state: "online",
      version: "v2",
      uptimeSeconds: 42,
      drives: [online("/warning", 80), online("/critical", 90)],
    },
    {
      endpoint: "node-2:9000",
      state: "online",
      version: "v2",
      uptimeSeconds: 0,
      drives: [
        online("/full", 100),
        unavailable("/offline", "offline"),
        unavailable("/faulty", "abnormal"),
        unavailable("/unknown", "unknown"),
      ],
    },
  ];
  const route = "**/api/v1/manage/overview";
  let status = 200;
  let mode = "online";
  let responseNodes = storageNodes;
  await page.route(route, (request) =>
    request.fulfill({
      status,
      json:
        status === 200
          ? {
              ...overview,
              mode,
              bucketCount: 12,
              objectCount: 0,
              objectBytes: null,
              versionCount: 54,
              deleteMarkerCount: 2,
              servers: responseNodes.length,
              storageNodes: responseNodes,
            }
          : { error: "测试请求失败" },
    }),
  );
  try {
    await goto("/manage/overview");
    const notices = page.getByRole("region", { name: "需关注的项目" });
    await expect(
      notices.getByText("node-2:9000 · /full · 接近满盘 100.0%"),
    ).toBeVisible();
    await expect(metrics.locator("strong")).toHaveText([
      "需关注",
      "12",
      "0",
      "—",
    ]);
    await expect(metrics.getByText("版本 54 · 删除标记 2")).toBeVisible();
    await expect(
      page.locator(".v2-instance").getByText("按节点查看"),
    ).toHaveCount(2);
    const nodes = storage.locator("details");
    await expect(
      page.getByText("驱动器容量对比", { exact: true }).first(),
    ).toBeVisible();
    await expect(nodes).toHaveCount(3);
    await expect(nodes.first()).toHaveJSProperty("open", false);
    await expect(nodes.nth(1)).toHaveJSProperty("open", true);
    await expect(nodes.last()).toHaveJSProperty("open", true);
    await shot("drive-capacity-multi-node");
    await nodes.first().locator("summary").press("Enter");
    const driveRow = (path) =>
      row.filter({ has: page.getByText(path, { exact: true }) });
    for (const [path, percent] of [
      ["/empty", 0],
      ["/below", 79],
      ["/warning", 80],
      ["/critical", 90],
      ["/full", 100],
    ]) {
      await expect(driveRow(path).getByRole("meter")).toHaveAttribute(
        "aria-valuenow",
        String(percent),
      );
      await expect(
        driveRow(path).locator(".v2-drive-heading strong"),
      ).toHaveText(percent.toFixed(1) + "%");
    }
    await expect(driveRow("/empty").getByText("0.0 B")).toBeVisible();
    await expect(driveRow("/warning").getByText("余量偏低")).toBeVisible();
    await expect(driveRow("/critical").getByText("接近满盘")).toBeVisible();
    for (const [path, state] of [
      ["/offline", "离线"],
      ["/faulty", "异常"],
      ["/unknown", "未知"],
    ]) {
      await expect(
        driveRow(path).getByText(state, { exact: true }),
      ).toBeVisible();
      await expect(driveRow(path).getByRole("meter")).toHaveCount(0);
    }
    await page.setViewportSize({ width: 320, height: 600 });
    assert.equal(
      await storage.evaluate((el) => el.scrollWidth - el.clientWidth),
      0,
    );
    const longPath = row.getByText(storageNodes[0].drives[2].path);
    assert.equal(
      await longPath.evaluate((el) => el.scrollWidth - el.clientWidth),
      0,
    );
    await longPath.scrollIntoViewIfNeeded();
    await shot("drive-long-path-mobile");
    await page.setViewportSize(desktopViewport);
    const timestamp = await clock.getAttribute("datetime");
    status = 503;
    await button("刷新").click();
    await expect(page.getByRole("alert")).toContainText("数据已过期");
    await expect(metrics.locator("strong").first()).toHaveText("待确认");
    await expect(nodes.first()).toHaveJSProperty("open", true);
    await expect(clock).toHaveAttribute("datetime", timestamp);
    await shot("overview-stale");
    status = 200;
    responseNodes = [];
    await button("重试").click();
    await expect(storage.getByText("暂无驱动器数据。")).toBeVisible();
    await expect(clock).not.toHaveAttribute("datetime", timestamp);
    await expect(page.getByText("刷新失败")).toHaveCount(0);
    await expect(metrics.locator("strong").first()).toHaveText("未知");
    mode = "initializing";
    await button("刷新").click();
    await expect(metrics.locator("strong").first()).toHaveText("初始化中");
    mode = "online";
    for (const [failure, text] of [
      [401, "登录已过期，请重新登录。"],
      [403, "没有访问权限"],
    ]) {
      status = 200;
      responseNodes = storageNodes;
      await button("刷新").click();
      await expect(notices).toBeVisible();
      status = failure;
      await button("刷新").click();
      await expect(storage).toHaveCount(0);
      await expect(clock).toHaveCount(0);
      await expect(metrics).toHaveCount(0);
      await expect(page.getByText(text, { exact: true })).toBeVisible();
    }
  } finally {
    await page.unroute(route);
  }
  const probe = await context.newPage();
  try {
    const calls = [];
    const settled = probe.locator(".v2-management-overview time");
    const visibility = (hidden) =>
      probe.evaluate((value) => {
        Object.defineProperty(document, "hidden", {
          configurable: true,
          value,
        });
        document.dispatchEvent(new Event("visibilitychange"));
      }, hidden);
    await probe.clock.install();
    await probe.route(route, async (request) => {
      const item = {};
      calls.push(item);
      if (calls.length === 2)
        await new Promise((resolve) => {
          item.release = resolve;
        });
      await request.fulfill({ json: overview });
    });
    await probe.goto(base + "/manage/overview");
    await expect(settled).toBeVisible();
    const firstTime = await settled.getAttribute("datetime");
    await probe.clock.fastForward(60100);
    await expect(button("刷新中", probe)).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await button("刷新中", probe).evaluate((el) => el.click());
    await visibility(true);
    await visibility(false);
    assert.equal(calls.length, 2);
    calls[1].release();
    await expect(settled).not.toHaveAttribute("datetime", firstTime);
    await visibility(true);
    await probe.clock.fastForward(120000);
    assert.equal(calls.length, 2);
    await visibility(false);
    await expect.poll(() => calls.length).toBe(3);
    await expect(button("刷新", probe)).toBeVisible();
    await visibility(true);
    await visibility(false);
    assert.equal(calls.length, 3);
  } finally {
    await probe.close();
  }
  pass("双主题概览、窄屏、节点与磁盘告警、刷新权限、后台暂停及防重复请求");
};
const openDetails = async (name) => {
  await row(name).getByRole("checkbox").check();
  await button("详情", row(name)).click();
  await expect(page.locator(".v2-object-details")).toBeVisible();
  await page.locator(".v2-object-layout").evaluate(async (layout) => {
    await Promise.all(
      layout.getAnimations().map((animation) => animation.finished),
    );
  });
};
const viewObject = async (name) => {
  await goto("/browser/" + bucket);
  await openDetails(name);
};
const previewAction = (root) =>
  root.getByRole("button", { name: /^(预览|试听)$/ });
const openRowPreview = async (name) => {
  const fileRow = row(name);
  await button(name, fileRow).focus();
  await previewAction(fileRow).click();
};
const preview = async (name) => {
  await goto("/browser/" + bucket);
  await openRowPreview(name);
  await expect(page.locator(".mi-dialog, .v2-preview").first()).toBeVisible();
};
const objectBody = async (key) => {
  const s = await client.getObject(bucket, key);
  const b = [];
  for await (const x of s) b.push(x);
  return Buffer.concat(b);
};
let accessKey = "";
try {
  await client.makeBucket(bucket);
  createdBuckets.push(bucket);
  for (const [file, type] of [
    ["tone.wav", "audio/wav"],
    ["tone.mp3", "audio/mpeg"],
    ["tone.flac", "audio/flac"],
    ["tone.m4a", "audio/mp4"],
    ["tone.ogg", "audio/ogg"],
    ["video.mp4", "video/mp4"],
  ])
    await client.putObject(
      bucket,
      file,
      fs.readFileSync(path.join(repo, ".local/audio-tests", file)),
      { "Content-Type": type },
    );
  await client.putObject(
    bucket,
    "sample.svg",
    Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400"><rect width="800" height="400" fill="#637774"/><text x="80" y="220" fill="#f8f7f2" font-size="40">MinIO preview fixture</text></svg>',
    ),
    { "Content-Type": "image/svg+xml" },
  );
  await client.putObject(bucket, "README.txt", Buffer.from("version one"), {
    "Content-Type": "text/plain",
  });
  const pdfPage = await context.newPage();
  await pdfPage.setContent(
    "<style>@page{size:A4;margin:40px}section{break-after:page;font:24px sans-serif}</style><section>Page one</section><section>Page two</section><section>Page three</section>",
  );
  const pdf = await pdfPage.pdf();
  await pdfPage.close();
  await client.putObject(bucket, "sample.pdf", pdf, {
    "Content-Type": "application/pdf",
  });
  // Login in both themes and compact viewport: geometry and fixed feedback do not move.
  const loginCurves = page.locator(".av-login-curves");
  for (const theme of ["vallum", "abyssus"]) {
    await goto("/login");
    await page.evaluate(
      (p) => localStorage.setItem("minio-appearance", p),
      theme,
    );
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await checkBrand(theme);
    assert.equal(
      (await page.locator(".mina-login-card").boundingBox()).width,
      414,
    );
    assert.equal((await page.locator("#accessKey").boundingBox()).height, 40);
    assert.equal(
      await page
        .locator("#accessKey")
        .evaluate((node) => getComputedStyle(node).borderRadius),
      "6px",
    );
    assert.equal(
      await page
        .locator("#secretKey")
        .evaluate((node) => getComputedStyle(node).borderRadius),
      "6px",
    );
    await expect(loginCurves).toBeVisible();
    const curveAppearance = await loginCurves.evaluate((svg) => ({
      pointerEvents: getComputedStyle(svg).pointerEvents,
      overflow: getComputedStyle(svg).overflow,
      fieldBorder: "rgb(175, 194, 188)",
      lines: [...svg.querySelectorAll("path")].map((line) => {
        const style = getComputedStyle(line);
        return [style.stroke, style.strokeOpacity, style.strokeWidth];
      }),
    }));
    assert.equal(curveAppearance.pointerEvents, "none");
    assert.equal(curveAppearance.overflow, "hidden");
    assert.deepEqual(
      curveAppearance.lines,
      theme === "abyssus"
        ? [
            ["rgb(27, 42, 56)", "1", "1px"],
            ["rgb(41, 60, 77)", "1", "1.1px"],
            ["rgb(31, 48, 64)", "1", "1px"],
          ]
        : [
            [curveAppearance.fieldBorder, "0.64", "1px"],
            [curveAppearance.fieldBorder, "1", "1.1px"],
            [curveAppearance.fieldBorder, "0.78", "1px"],
          ],
    );
    await page.emulateMedia({ reducedMotion: "reduce" });
    assert.deepEqual(
      await loginCurves.evaluate((svg) =>
        [...svg.querySelectorAll("path")].map((line) => [
          getComputedStyle(line).transform,
          line.getAnimations().length,
        ]),
      ),
      [
        ["none", 0],
        ["none", 0],
        ["none", 0],
      ],
    );
    await shot("login-" + theme);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const loginAnimation = await loginCurves.evaluateHandle(async (svg) => {
      const animations = svg.getAnimations({ subtree: true });
      await Promise.all(animations.map((animation) => animation.ready));
      return { svg, animations, startTime: animations[0]?.startTime };
    });
    const assertLoginAnimationContinues = async () => {
      assert.equal(
        await loginAnimation.evaluate(({ svg, animations, startTime }) => {
          const current = svg.getAnimations({ subtree: true });
          return (
            svg.isConnected &&
            current.length === 3 &&
            current.every(
              (animation, index) =>
                animation === animations[index] &&
                animation.startTime === startTime,
            )
          );
        }),
        true,
      );
    };
    await page.locator("#accessKey").fill("invalid-v2-user");
    await page.locator("#secretKey").fill("invalid-v2-password");
    const before = await page.locator("#do-login").boundingBox();
    let submitLogin;
    const pendingLogin = new Promise((resolve) => {
      submitLogin = resolve;
    });
    await page.route(
      "**/api/v1/login",
      async (route) => {
        await pendingLogin;
        await route.continue();
      },
      { times: 1 },
    );
    await button("登录").click();
    try {
      await expect(button("登录中…")).toBeDisabled();
      await expect(page.getByRole("status")).toHaveText(
        "正在验证凭据，请稍候。",
      );
      await assertLoginAnimationContinues();
      await shot("login-pending-" + theme);
    } finally {
      submitLogin();
    }
    await expect(page.getByRole("alert")).toHaveText(
      "用户名或密码不正确，请核对后重试。",
    );
    await assertLoginAnimationContinues();
    await loginAnimation.dispose();
    assert.equal((await page.locator("#do-login").boundingBox()).y, before.y);
    await shot("login-error-" + theme);
    await page.setViewportSize({ width: 320, height: 360 });
    await expect(loginCurves).toBeHidden();
    await page.locator("#secretKey").focus();
    await expect(page.locator("#secretKey")).toBeInViewport();
    await page.getByRole("alert").scrollIntoViewIfNeeded();
    await expect(page.getByRole("alert")).toBeInViewport();
    await page.locator("#do-login").scrollIntoViewIfNeeded();
    await expect(page.locator("#do-login")).toBeInViewport();
    await shot("login-mobile-short-" + theme);
    await page.setViewportSize(desktopViewport);

    await button("显示密码").click();
    await expect(page.locator("#secretKey")).toHaveAttribute("type", "text");
    await button("隐藏密码").click();
    await page.setViewportSize(compactViewport);
    await expect(loginCurves).toBeVisible();
    assert.deepEqual(await loginCurves.boundingBox(), {
      x: 0,
      y: 0,
      ...compactViewport,
    });
    const loop = await loginCurves.evaluate(async (svg) => {
      const lines = [...svg.querySelectorAll("path")];
      const animations = lines.map((line) => line.getAnimations()[0]);
      animations.forEach((animation) => animation.pause());
      await Promise.all(animations.map((animation) => animation.ready));
      const timing = animations.map((animation) => {
        const { duration, iterations } = animation.effect.getTiming();
        return [duration, iterations === Infinity];
      });
      const keyframes = [0, 8000, 16000].map((time) => {
        animations.forEach((animation) => {
          animation.currentTime = time;
        });
        return lines.map((line) => {
          const matrix = new DOMMatrixReadOnly(
            getComputedStyle(line).transform,
          );
          return [matrix.a, matrix.d, matrix.e, matrix.f];
        });
      });
      return { timing, keyframes };
    });
    assert.deepEqual(loop.timing, [
      [16000, true],
      [16000, true],
      [16000, true],
    ]);
    const rest = [
      [1, 1, 0, 0],
      [1, 1, 0, 0],
      [1, 1, 0, 0],
    ];
    assert.deepEqual(loop.keyframes, [
      rest,
      [
        [1.035, 1.009, -12, -8],
        [1.04, 1.013, -10, -6],
        [1.028, 1.008, -7, -4],
      ],
      rest,
    ]);
    await shot("login-compact-" + theme);
    await loginCurves.evaluate((svg) => {
      svg.getAnimations({ subtree: true }).forEach((animation) => {
        animation.currentTime = 8000;
      });
    });
    await shot("login-curves-expanded-" + theme);
    await page.setViewportSize(desktopViewport);
  }
  pass(
    "双主题登录曲线、8 秒展开、16 秒回位、状态连续、减少动态效果及移动端布局",
  );
  pass("双主题登录、提交中、错误文案、固定反馈、密码显隐、1280×720");
  await page.locator("#accessKey").fill(env.MINIO_ROOT_USER);
  await page.locator("#secretKey").fill(env.MINIO_ROOT_PASSWORD);
  await button("登录").click();
  await page.waitForURL("**/browser*");
  await expect(page.locator("#acknowledge-confirm")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#acknowledge-confirm")).toBeVisible();
  await shot("license-consent");
  const faqButton = button("Frequently Asked Questions");
  await faqButton.click();
  await expect(faqButton).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator(".v2-license-faq")).toContainText("GNU AGPL v3");
  await page.setViewportSize({ width: 320, height: 600 });
  await expect(dialog()).toBeInViewport({ ratio: 0.99 });
  await shot("license-faq-mobile");
  await faqButton.click();
  await page.setViewportSize(desktopViewport);
  await page.locator("#acknowledge-confirm").click();
  await expect(nav).toBeVisible();
  assert.deepEqual(await bar.boundingBox(), {
    x: 0,
    y: 0,
    width: 1440,
    height: 64,
  });
  assert.deepEqual(
    await nav.locator(":scope > :is(button,a)").allTextContents(),
    ["存储桶", "系统管理", "访问管理"],
  );
  await expect(
    page.getByRole("heading", { name: "存储桶", exact: true }),
  ).toBeVisible();
  for (const theme of ["vallum", "abyssus"]) {
    await setTheme(theme);
    await checkBrand(theme);
    await page.setViewportSize({ width: 390, height: 844 });
    await checkBrand(theme);
    await page.setViewportSize(desktopViewport);
  }
  const startup = await browser.newPage({ colorScheme: "dark" });
  try {
    await startup.route("**/static/js/**", (route) => route.abort());
    await startup.goto(base + "/login");
    await expect(startup.locator("html")).toHaveAttribute(
      "data-theme",
      "abyssus",
    );
    await checkFavicon(startup, "abyssus");
  } finally {
    await startup.close();
  }
  await page.emulateMedia({ colorScheme: "light" });
  await openAppearance();
  await page.getByRole("button", { name: /^跟随系统/ }).click();
  await page.keyboard.press("Escape");
  await checkBrand("vallum");
  await page.emulateMedia({ colorScheme: "dark" });
  await checkBrand("abyssus");
  await setTheme("abyssus");
  await page.emulateMedia({ colorScheme: null });
  pass("双主题登录、桌面和移动标志，标签页图标首屏、手动及系统切换");
  await checkStorageOverview();
  await goto("/browser");
  await page.keyboard.press("Control+k");
  const jump = page.getByRole("combobox", { name: "搜索页面或存储桶" });
  await jump.fill(bucket);
  await expect(
    page.getByRole("option", { name: bucket, exact: true }),
  ).toBeVisible();
  await shot("quick-jump");
  await jump.press("Enter");
  await expect(page).toHaveURL(base + "/browser/" + bucket);
  await button("tone.wav").click({ button: "right" });
  await expect(menuItem("试听")).toBeVisible();
  await shot("context-menu");
  await menuItem("详情").click();
  await expect(page.locator(".mina-detail")).toContainText("tone.wav");
  await button("关闭对象详情").click();
  await expect(page.locator(".mina-detail")).toHaveCount(0);
  for (const viewport of [
    desktopViewport,
    { width: 390, height: 844 },
    { width: 320, height: 600 },
  ]) {
    await page.setViewportSize(viewport);
    const { width } = viewport;
    await button("更多操作").click();
    await menuItem("历史回溯").click();
    await expect(page.locator(".mi-drawer")).toHaveCount(width < 701 ? 1 : 0);
    await button("选择日期").click();
    await expect(page.locator(".mina-calendar")).toBeVisible();
    await button("上个月").click();
    await shot("calendar-" + width);
    await page
      .locator('.mina-days button[data-outside="false"]')
      .first()
      .click();
    await choose(page.getByLabel("分钟", { exact: true }), "07");
    await expect(page.getByLabel("回溯时间", { exact: true })).toHaveValue(
      /:07:/,
    );
    await expect
      .poll(() => dialog().evaluate((n) => n.scrollWidth - n.clientWidth))
      .toBe(0);
    await shot("rewind-" + width);
    await button("取消").click();
    await expect(dialog()).toHaveCount(0);
    await expect
      .poll(() =>
        page
          .locator(".v2-file-pagination")
          .evaluate((n) => n.scrollWidth - n.clientWidth),
      )
      .toBe(0);
  }
  await page.setViewportSize(desktopViewport);
  await goto("/browser");
  pass("快速跳转、对象右键操作、日历和时分秒、窄屏分页与表单尺寸");
  // Test the UI mutation itself, then independently verify backend state.
  const newBucket = "v2-created-" + suffix;
  await button("创建存储桶").click();
  await dialog().getByLabel("存储桶名称", { exact: true }).fill("Invalid Name");
  await button("创建存储桶", dialog()).click();
  await expect(dialog().locator("input:invalid")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(button("创建存储桶")).toBeFocused();
  await button("创建存储桶").click();
  await dialog().getByLabel("存储桶名称", { exact: true }).fill(newBucket);
  await button("创建存储桶", dialog()).click();
  await expect(dialog()).toHaveCount(0);
  createdBuckets.push(newBucket);
  assert.equal(await client.bucketExists(newBucket), true);
  await expect(
    page.getByRole("link", { name: newBucket, exact: true }),
  ).toBeVisible({ timeout: 8000 });
  await page.getByLabel("筛选存储桶").fill(bucket);
  await expect(
    page.getByRole("link", { name: bucket, exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: bucket, exact: true }).click();
  await expect(button("tone.wav")).toBeVisible();
  assert.equal(
    (await page.locator(".v2-table tbody tr").first().boundingBox()).height,
    42,
  );
  await page.getByLabel("筛选对象").fill("no-match-v2");
  await expect(
    page.getByText("没有找到匹配的对象", { exact: true }),
  ).toBeVisible();
  await shot("objects-no-results");
  await page.getByLabel("筛选对象").fill("");
  pass("创建存储桶、流式对象列表、筛选、紧凑行高");
  await checkQuietPrefix();
  // Upload into a new path with UTF-8 and spaces; verify bytes and delete via the UI.
  await button("更多操作").click();
  await menuItem("新建路径").click();
  await dialog().getByLabel("路径名称", { exact: true }).fill("审阅 文件");
  await button("进入路径", dialog()).click();
  await expect(page.getByText("此路径暂无对象", { exact: true })).toBeVisible();
  await button("上传").click();
  await dialog()
    .locator('input[type="file"]')
    .first()
    .setInputFiles({
      name: "新文件.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("uploaded through v2"),
    });
  await shot("upload-queued");
  await button("开始上传", dialog()).click();
  await expect(dialog().getByText(/已完成/)).toBeVisible();
  await button("完成", dialog()).click();
  assert.equal(
    (await objectBody("审阅 文件/新文件.txt")).toString(),
    "uploaded through v2",
  );
  await openDetails("新文件.txt");
  await button("更多对象操作").click();
  await menuItem("删除").click();
  await shot("delete-object");
  await button("确认删除", dialog()).click();
  await expect(dialog()).toHaveCount(0);
  assert.equal(
    (await client.listObjectsV2(bucket, "审阅 文件/", true).toArray()).length,
    0,
  );
  pass("新建路径、含中文和空格的真实上传、删除");
  const fixtures = [
    "delete-a.txt",
    "delete-b.txt",
    "delete-c.txt",
    "delete-prefix/a.txt",
    "delete-prefix-other.txt",
  ];
  for (const key of fixtures)
    await client.putObject(bucket, key, Buffer.from(key));
  await goto("/browser/" + bucket);
  const selectKey = (key) =>
    page.getByRole("checkbox", { name: "选择 " + key, exact: true }).check();
  const batchDelete = async () => {
    await button("批量操作").click();
    await menuItem("删除").click();
    await expect(
      dialog().getByRole("heading", { name: "删除所选对象" }),
    ).toBeVisible();
  };
  const targets = dialog().locator(".v2-delete-targets bdi");
  await selectKey(fixtures[0]);
  await button(fixtures[1], row(fixtures[1])).focus();
  await button("详情", row(fixtures[1])).click();
  await expect(page.locator(".v2-object-details")).toContainText(fixtures[1]);
  await batchDelete();
  await expect(targets).toHaveText([fixtures[0]]);
  await shot("delete-selection-with-details");
  await button("确认删除", dialog()).click();
  await expect(dialog()).toHaveCount(0);
  assert.equal((await objectBody(fixtures[1])).toString(), fixtures[1]);
  await button("关闭对象详情").click();
  await selectKey(fixtures[1]);
  await selectKey(fixtures[2]);
  const deletes = [];
  const interceptDelete = async (route) => {
    const [{ path }] = route.request().postDataJSON();
    deletes.push(path);
    if (
      path === fixtures[2] &&
      deletes.filter((key) => key === path).length === 1
    )
      return route.fulfill({
        status: 503,
        json: { detailedMessage: "模拟删除失败" },
      });
    return route.continue();
  };
  await page.route("**/delete-objects*", interceptDelete);
  await batchDelete();
  await button("确认删除", dialog()).click();
  await expect(targets).toHaveText([fixtures[2]]);
  await expect(dialog()).toContainText("已删除 1 项");
  await shot("delete-retry");
  await button("确认删除", dialog()).click();
  await expect(dialog()).toHaveCount(0);
  await page.unroute("**/delete-objects*", interceptDelete);
  assert.deepEqual(deletes.sort(), [fixtures[1], fixtures[2], fixtures[2]]);
  await selectKey("delete-prefix/");
  await batchDelete();
  await expect(dialog()).toContainText("递归删除");
  await button("确认删除", dialog()).click();
  await expect(dialog()).toHaveCount(0);
  assert.deepEqual(
    (await client.listObjectsV2(bucket, "delete-", true).toArray()).map(
      (o) => o.name,
    ),
    [fixtures[4]],
  );
  pass("勾选与详情分离、删除失败只重试未完成项、递归删除保留同名前缀对象");
  await page.setViewportSize({ width: 390, height: 844 });
  await goto("/browser/" + bucket);
  await button("上传").click();
  await dialog()
    .locator('input[type="file"]')
    .first()
    .setInputFiles({
      name: "retry.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("retry upload"),
    });
  await page.route(
    "**/objects/upload?**",
    (route) =>
      route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ detailedMessage: "测试网络故障" }),
      }),
    { times: 1 },
  );
  await button("开始上传", dialog()).click();
  await expect(dialog().getByText(/测试网络故障/)).toBeVisible();
  const uploadSheet = await dialog().boundingBox();
  assert.equal(uploadSheet.y + uploadSheet.height, 844);
  await shot("upload-failed-mobile");
  await button("重试失败项", dialog()).click();
  await expect(dialog().getByText(/已完成/)).toBeVisible();
  await button("完成", dialog()).click();
  assert.equal((await objectBody("retry.txt")).toString(), "retry upload");
  await page.setViewportSize(desktopViewport);
  pass("移动上传底部面板、失败反馈和真实重试");
  const folderDir = fs.mkdtempSync(path.join(os.tmpdir(), "v2-upload-folder-"));
  try {
    fs.mkdirSync(path.join(folderDir, "子目录"));
    fs.writeFileSync(
      path.join(folderDir, "子目录", "folder.txt"),
      "folder upload bytes",
    );
    await button("上传").click();
    await dialog()
      .locator('input[type="file"]')
      .nth(1)
      .setInputFiles(folderDir);
    await button("开始上传", dialog()).click();
    await expect(dialog().getByText(/已完成/)).toBeVisible();
    await button("完成", dialog()).click();
    assert.equal(
      (
        await objectBody(path.basename(folderDir) + "/子目录/folder.txt")
      ).toString(),
      "folder upload bytes",
    );
  } finally {
    fs.rmSync(folderDir, { recursive: true, force: true });
  }
  let pendingUpload;
  const holdUpload = (route) => {
    pendingUpload = route;
  };
  await page.route("**/objects/upload?**", holdUpload);
  await button("上传").click();
  await dialog()
    .locator('input[type="file"]')
    .first()
    .setInputFiles({
      name: "cancelled.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("cancelled upload"),
    });
  await button("开始上传", dialog()).click();
  await expect.poll(() => !!pendingUpload).toBe(true);
  await dialog()
    .locator(".v2-upload-list")
    .getByRole("button", { name: "取消", exact: true })
    .click();
  await pendingUpload.abort().catch(() => {});
  await expect(dialog().getByText(/已取消/)).toBeVisible();
  await dialog()
    .locator("footer")
    .getByRole("button", { name: "取消", exact: true })
    .click();
  await page.unroute("**/objects/upload?**", holdUpload);
  await assert.rejects(() => client.statObject(bucket, "cancelled.txt"));
  pass("真实文件夹上传保留目录、取消传输且对象未落盘");

  // Details, tags, signed expiry and version recovery.
  await viewObject("tone.wav");
  await button("更多对象操作").click();
  await menuItem("标签").click();
  await dialog().getByLabel("标签键", { exact: true }).fill("review");
  await dialog().getByLabel("标签值", { exact: true }).fill("v2");
  await shot("tags");
  await button("保存标签", dialog()).click();
  await expect(dialog()).toHaveCount(0);
  assert.equal(
    (await client.getObjectTagging(bucket, "tone.wav"))[0].Value,
    "v2",
  );
  await button("更多对象操作").click();
  await menuItem("分享").click();
  const expiry = dialog().getByLabel("有效期");
  await expect(dialog().getByLabel("分享链接")).not.toHaveValue("");
  await expiry.click();
  const lastExpiry = await page.getByRole("option").last().innerText();
  await page.keyboard.press("Escape");
  const longest = [...lastExpiry.matchAll(/(\d+)\s*(天|小时|分钟|秒)/g)].reduce(
    (sum, [, num, unit]) =>
      sum + Number(num) * { 天: 86400, 小时: 3600, 分钟: 60, 秒: 1 }[unit],
    0,
  );
  assert.ok(longest > 0);
  const initialLink = new URL(
    await dialog().getByLabel("分享链接").inputValue(),
  );
  const defaultSignature = new URL(
    Buffer.from(
      decodeURIComponent(initialLink.pathname.split("/").pop()),
      "base64url",
    ).toString(),
  );
  await expect(expiry).toHaveText(lastExpiry);
  assert.ok(longest <= 604800);
  assert.equal(
    defaultSignature.searchParams.get("X-Amz-Expires"),
    String(longest),
  );
  await choose(expiry, "1 小时");
  await expect(dialog().getByLabel("分享链接")).not.toHaveValue("");
  const shared = await dialog().getByLabel("分享链接").inputValue();
  const signed = new URL(
    Buffer.from(
      decodeURIComponent(new URL(shared).pathname.split("/").pop()),
      "base64url",
    ).toString(),
  );
  assert.equal(signed.searchParams.get("X-Amz-Expires"), "3600");
  const sharedResponse = await fetch(shared);
  assert.equal(sharedResponse.status, 200);
  assert.equal(
    (await sharedResponse.arrayBuffer()).byteLength,
    (await client.statObject(bucket, "tone.wav")).size,
  );
  await shot("share");
  await button("复制链接", dialog()).click();
  await expect(dialog().getByText("链接已复制。")).toBeVisible();
  await close();
  await page.route(
    "**/buckets/max-share-exp",
    (route) => route.fulfill({ json: { exp: 43200 } }),
    { times: 1 },
  );
  await button("更多对象操作").click();
  await menuItem("分享").click();
  await expect(expiry).toHaveText("12 小时");
  await expect(dialog().getByLabel("分享链接")).not.toHaveValue("");
  const customLink = new URL(
    await dialog().getByLabel("分享链接").inputValue(),
  );
  assert.equal(
    new URL(
      Buffer.from(
        decodeURIComponent(customLink.pathname.split("/").pop()),
        "base64url",
      ).toString(),
    ).searchParams.get("X-Amz-Expires"),
    "43200",
  );
  await close();
  pass("元数据、标签、分享默认及 12 小时时限、签名和下载内容校验");
  await api("/buckets/" + bucket + "/versioning", "PUT", { status: "Enabled" });
  await client.putObject(bucket, "versioned.txt", Buffer.from("old version"));
  await new Promise((r) => setTimeout(r, 40));
  await client.putObject(bucket, "versioned.txt", Buffer.from("new version"));
  await viewObject("versioned.txt");
  await button("更多对象操作").click();
  await menuItem("版本").click();
  await expect(dialog().locator("tbody tr")).toHaveCount(2);
  await shot("versions");
  await button("历史版本", dialog()).last().click();
  await button("恢复此版本", dialog()).click();
  await shot("restore-version");
  await button("恢复版本", dialog()).click();
  await expect(dialog()).toHaveCount(0);
  assert.equal((await objectBody("versioned.txt")).toString(), "old version");
  pass("历史版本列表和恢复后内容校验");
  const purgeKey = "purge.txt",
    sibling = purgeKey + "-" + purgeKey;
  for (const key of [purgeKey, sibling])
    for (const value of ["first", "second"])
      await client.putObject(bucket, key, Buffer.from(value));
  await client.removeObject(bucket, purgeKey);
  await client.putObject(bucket, purgeKey, Buffer.from("third"));
  await goto("/browser/" + bucket);
  await selectKey(purgeKey);
  await batchDelete();
  await dialog().getByLabel("同时删除所有版本").check();
  await expect(dialog()).toContainText("所有版本及删除标记");
  await shot("delete-all-versions");
  await button("永久删除所有版本", dialog()).click();
  await expect(dialog()).toHaveCount(0);
  const versions = [];
  for await (const item of client.listObjects(bucket, purgeKey, true, {
    IncludeVersion: true,
  }))
    versions.push(item.name);
  assert.deepEqual(versions, [sibling, sibling]);
  pass("删除精确键的全部版本和删除标记，同前缀且同后缀的对象保留两版");
  await preview("tone.wav");
  const spectrum = page.locator(".ma-workbench canvas.ma-spec");
  await expect(spectrum).toBeVisible({ timeout: 25000 });
  assert.equal(await page.locator("audio").evaluate((e) => e.paused), true);
  await shot("audio-workbench");
  await expect(page.locator(".ma-analysis aside")).toBeVisible();
  await button("分析参数").click();
  await expect(page.locator(".ma-analysis aside")).toHaveCount(0);
  await expect(spectrum).toBeVisible();
  await page.setViewportSize(compactViewport);
  await expect(spectrum).toBeInViewport();
  await shot("analysis-compact");
  await button("关闭", dialog()).click();
  await expect(dialog()).toHaveCount(0);
  await checkWorkspace("存储桶");
  await page.setViewportSize(desktopViewport);
  pass("直接进入 Mina Audio 工作台、参数和窄屏");
  for (const ext of ["mp3", "flac", "m4a", "ogg"]) {
    await preview("tone." + ext);
    await expect(button("播放")).toBeEnabled({ timeout: 20000 });
    await button("播放").click();
    await expect(button("暂停")).toBeVisible();
    await button("暂停").click();
  }
  pass("WAV、MP3、FLAC、M4A、OGG 编码播放");
  await client.putObject(
    bucket,
    "unsupported.zip",
    Buffer.from([80, 75, 3, 4, 0]),
    {
      "Content-Type": "application/zip",
    },
  );
  for (const [name, key] of [
    ["sample.svg", "image"],
    ["sample.pdf", "pdf"],
    ["video.mp4", "video"],
    ["unsupported.zip", "unsupported"],
  ]) {
    await preview(name);
    if (key === "image")
      await expect(page.locator(".v2-image-stage img")).toBeVisible();
    if (key === "pdf") {
      await expect(page.getByText("第 1 页 / 共 3 页")).toBeVisible();
      await button("下一页").click();
      await expect(page.getByText("第 2 页 / 共 3 页")).toBeVisible();
    }
    if (key === "video") {
      await button("播放").click();
      await expect(button("暂停")).toBeVisible();
      await button("暂停").click();
    }
    for (const theme of ["vallum", "abyssus"]) {
      await setTheme(theme);
      await checkWorkspace("存储桶");
      await shot(key + "-" + theme);
      await page.setViewportSize(compactViewport);
      await checkWorkspace("存储桶");
      if (key === "pdf" || key === "video") {
        const controls = await page.locator(".v2-media-controls").boundingBox();
        assert.ok(controls.y + controls.height <= 720);
      }
      await shot(key + "-compact-" + theme);
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(button("关闭预览")).toBeVisible();
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth),
        390,
      );
      if (key === "pdf" || key === "video") {
        const controls = await page.locator(".v2-media-controls").boundingBox();
        assert.ok(controls.x >= 0 && controls.x + controls.width <= 390);
      }
      await shot(key + "-mobile-" + theme);
      await page.setViewportSize(desktopViewport);
    }
    await button("关闭预览").click();
    await expect(page).toHaveURL(base + "/browser/" + bucket);
    await expect(page.locator(".v2-object-details")).toHaveCount(0);
    await expect(row(name).getByRole("checkbox")).not.toBeChecked();
  }
  pass("双主题三种尺寸图片、PDF 翻页、视频播放、非预览格式降级及返回对象");

  const sampleLimit = 1024 * 1024;
  const longLog = Buffer.concat([
    Buffer.from("普通日志\n".repeat(260) + "search-target\n"),
    Buffer.alloc(sampleLimit, 120),
    Buffer.from("unread-tail"),
  ]);
  const csvHead = Buffer.from(
    'id,note\n00123,"第一行,带逗号\n第二行 ""引用"""\n90000,"',
  );
  const hugeCsv = Buffer.concat([
    csvHead,
    Buffer.alloc(sampleLimit, 120),
    Buffer.from('"\n'),
  ]);
  const markdown = [
    "# Markdown 示例",
    "",
    "|名称|状态|",
    "|---|---|",
    "|对象|可预览|",
    "",
    "![图片替代文字](https://example.invalid/preview-test.png)",
    "",
    '<div data-preview-html="ignored">原始标签</div>',
  ].join("\n");
  for (const [name, body, type] of [
    ["README", "无扩展名文本", "application/octet-stream"],
    ["empty.txt", Buffer.alloc(0), "text/plain"],
    ["source.py", "def hello():\n    return 42\n", "application/octet-stream"],
    ["source.c", "int main(void) { return 0; }\n", "text/plain"],
    ["legacy.txt", Buffer.from([0xd6, 0xd0, 0xce, 0xc4]), "text/plain"],
    [
      "report.csv",
      'id,note\n00123,"第一行,带逗号\n第二行 ""引用"""\n00456\n',
      "text/csv",
    ],
    ["report.tsv", "id\t说明\n00001\t制表数据\n", "text/tab-separated-values"],
    ["malformed.csv", 'id,note\n1,"未闭合', "text/csv"],
    ["README.md", markdown, "text/markdown"],
    ["binary.txt", Buffer.from([80, 75, 3, 4, 0]), "text/plain"],
    ["long.log", longLog, "text/plain"],
    ["huge.csv", hugeCsv, "text/csv"],
    ["delayed.txt", "等待中", "text/plain"],
  ]) {
    await client.putObject(bucket, name, Buffer.from(body), {
      "Content-Type": type,
    });
  }
  const source = page.getByRole("region", { name: "文本内容" });
  await preview("README");
  await expect(source).toContainText("无扩展名文本");
  await button("复制预览内容").click();
  await expect(page.getByText("已复制", { exact: true })).toBeVisible();
  assert.equal(
    await page.evaluate(() => navigator.clipboard.readText()),
    "无扩展名文本",
  );
  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", { value: undefined }),
  );
  await button("复制预览内容").click();
  const manualCopy = page.getByRole("textbox", {
    name: "请复制已选中的预览内容",
  });
  await expect(manualCopy).toBeFocused();
  assert.deepEqual(
    await manualCopy.evaluate((field) => [
      field.selectionStart,
      field.selectionEnd,
    ]),
    [0, "无扩展名文本".length],
  );
  await preview("empty.txt");
  await expect(page.getByRole("heading", { name: "文件为空" })).toBeVisible();
  await preview("legacy.txt");
  await expect(
    page.getByRole("heading", { name: "无法解码文本" }),
  ).toBeVisible();
  await choose(page.getByRole("combobox", { name: "文本编码" }), "GB18030");
  await expect(source).toContainText("中文");
  await preview("binary.txt");
  await expect(
    page.getByRole("heading", { name: "此文件暂不支持在线预览" }),
  ).toBeVisible();
  for (const [name, keyword] of [
    ["source.py", "def"],
    ["source.c", "int"],
  ]) {
    await preview(name);
    await expect(
      source.locator(".token.keyword").getByText(keyword, { exact: true }),
    ).toBeVisible();
  }
  const grid = page.getByRole("table", { name: "预览表格" });
  await preview("report.csv");
  await expect(
    grid.getByRole("cell", { name: "00123", exact: true }),
  ).toBeVisible();
  await expect(
    grid.getByRole("cell", {
      name: '第一行,带逗号 第二行 "引用"',
      exact: true,
    }),
  ).toBeVisible();
  await page.getByRole("checkbox", { name: "首行作为表头" }).uncheck();
  await expect(grid.getByRole("columnheader", { name: "列 1" })).toBeVisible();
  await expect(
    grid.getByRole("cell", { name: "id", exact: true }),
  ).toBeVisible();
  await button("原文").click();
  await expect(source).toContainText("00456");
  await preview("report.tsv");
  await expect(
    grid.getByRole("cell", { name: "00001", exact: true }),
  ).toBeVisible();
  await preview("malformed.csv");
  await expect(
    page.getByRole("heading", { name: "表格格式无法解析" }),
  ).toBeVisible();
  await button("查看原文").click();
  await expect(source).toContainText("未闭合");
  await preview("huge.csv");
  await expect(
    page.getByText("仅预览前 1 MiB，完整文件可下载。"),
  ).toBeVisible();
  await expect(grid.getByRole("cell", { name: "00123" })).toBeVisible();
  await expect(grid.getByRole("cell", { name: "90000" })).toHaveCount(0);

  const requestFor = (name) => (value) => {
    const url = new URL(value.url());
    return (
      url.pathname.endsWith("/objects/download") &&
      url.searchParams.get("prefix") === name
    );
  };
  const partial = page.waitForResponse(requestFor("long.log"));
  await preview("long.log");
  const response = await partial;
  assert.equal(response.status(), 206);
  assert.equal(response.request().headers().range, "bytes=0-1048575");
  await expect(
    page.getByText("仅预览前 1 MiB，完整文件可下载。"),
  ).toBeVisible();
  const search = page.getByRole("searchbox", { name: "搜索预览内容" });
  await search.fill("search-target");
  await search.press("Enter");
  await expect(source.locator("[data-matched]")).toContainText("search-target");
  await page.getByRole("checkbox", { name: "自动换行" }).check();
  await expect(source.locator(".v2-text-wrap")).toBeVisible();
  await search.fill("unread-tail");
  await expect(page.getByText("无匹配", { exact: true })).toBeVisible();
  const download = page.waitForEvent("download");
  await button("下载").click();
  assert.deepEqual(fs.readFileSync(await (await download).path()), longLog);

  const downloadRoute = "**/objects/download?**";
  const denyTextRead = (route) =>
    requestFor("README")(route.request())
      ? route.fulfill({ status: 403, body: "denied" })
      : route.continue();
  await page.route(downloadRoute, denyTextRead);
  await preview("README");
  await expect(page.getByRole("alert")).toContainText("访问权限");
  await page.unroute(downloadRoute, denyTextRead);
  await button("重试").click();
  await expect(source).toContainText("无扩展名文本");

  let release;
  const held = new Promise((resolve) => {
    release = resolve;
  });
  const holdTextRead = async (route) => {
    if (!requestFor("delayed.txt")(route.request())) return route.continue();
    await held;
    await route.abort().catch(() => {});
  };
  await page.route(downloadRoute, holdTextRead);
  try {
    const started = page.waitForRequest(requestFor("delayed.txt"));
    const cancelled = page.waitForEvent("requestfailed", {
      predicate: requestFor("delayed.txt"),
    });
    await preview("delayed.txt");
    await started;
    await button("关闭预览").click();
    assert.match((await cancelled).failure().errorText, /ERR_ABORTED/);
    await openRowPreview("README");
    await expect(source).toContainText("无扩展名文本");
  } finally {
    release();
    await page.unroute(downloadRoute, holdTextRead);
  }

  await goto("/browser/" + bucket);
  const selectedSources = ["source.c", "source.py"].map((name) =>
    row(name).getByRole("checkbox"),
  );
  for (const checkbox of selectedSources) await checkbox.check();
  const report = button("report.csv", row("report.csv"));
  const reportDetails = page.getByRole("complementary", { name: "对象详情" });
  await report.press("Enter");
  await expect(page).toHaveURL(
    base + "/browser/" + bucket + "?preview=report.csv",
  );
  await expect(reportDetails).toHaveCount(0);
  await expect(
    grid.getByRole("cell", { name: "00123", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(report).toBeFocused();
  await button("详情", row("report.csv")).click();
  await expect(
    reportDetails.getByRole("heading", { name: "report.csv" }),
  ).toBeVisible();
  await button("预览", reportDetails).click();
  await button("关闭预览").click();
  await expect(reportDetails).toBeVisible();
  await button("关闭对象详情", reportDetails).click();
  await expect(reportDetails).toHaveCount(0);
  await expect(report).toBeFocused();
  for (const checkbox of selectedSources) await expect(checkbox).toBeChecked();
  await expect(row("report.csv").getByRole("checkbox")).not.toBeChecked();

  const previewWindow = page.locator(".v2-preview");
  const previewTitle = previewWindow.locator("h2").first();
  const filterReports = page.getByRole("searchbox", { name: "筛选对象" });
  await filterReports.fill("report.");
  await openRowPreview("report.csv");
  await expect(previewTitle).toHaveText("report.csv");
  await expect(page.locator(".v2-browser[inert]")).toBeVisible();
  const previewBounds = await previewWindow.boundingBox();
  assert.equal(previewBounds.width, 960);
  assert.ok(previewBounds.height < 560);
  await expect(button("上一个对象", previewWindow)).toBeDisabled();
  await page.keyboard.press("ArrowRight");
  await expect(previewTitle).toHaveText("report.tsv");
  await expect(button("下一个对象", previewWindow)).toBeDisabled();
  const switchedBounds = await previewWindow.boundingBox();
  assert.deepEqual(
    [switchedBounds.x, switchedBounds.y, switchedBounds.width],
    [previewBounds.x, previewBounds.y, previewBounds.width],
  );
  await button("上一个对象", previewWindow).click();
  await expect(previewTitle).toHaveText("report.csv");
  await button("下一个对象", previewWindow).click();
  await expect(previewTitle).toHaveText("report.tsv");
  await page.goBack();
  await expect(previewWindow).toHaveCount(0);
  await expect(filterReports).toHaveValue("report.");
  await expect(report).toBeFocused();
  await page.goForward();
  await expect(previewTitle).toHaveText("report.tsv");
  await page.keyboard.press("Escape");
  await expect(previewWindow).toHaveCount(0);
  await expect(filterReports).toHaveValue("report.");
  await filterReports.fill("");
  for (const checkbox of selectedSources) await expect(checkbox).toBeChecked();
  pass("限宽预览窗、同一筛选结果切换、固定位置、浏览器历史、关闭和勾选保留");

  for (const theme of ["vallum", "abyssus"]) {
    await page.setViewportSize(compactViewport);
    await setTheme(theme);
    await preview("README.md");
    await expect(source).toContainText("# Markdown 示例");
    await button("渲染").click();
    const rendered = page.getByRole("article", { name: "Markdown 渲染" });
    await expect(
      rendered.getByRole("heading", { name: "Markdown 示例" }),
    ).toBeVisible();
    await expect(rendered.getByRole("cell", { name: "可预览" })).toBeVisible();
    await expect(rendered.getByText("图片替代文字")).toBeVisible();
    await expect(rendered.locator("img, [data-preview-html]")).toHaveCount(0);
    await checkWorkspace("存储桶");
    await shot("text-markdown-" + theme);

    await page.setViewportSize({ width: 390, height: 844 });
    await goto("/browser/" + bucket);
    await report.click();
    await expect(grid.getByRole("cell", { name: "00123" })).toBeVisible();
    await button("关闭预览").click();
    await button("查看对象详情 report.csv").click();
    const mobileDetails = page.locator(".mi-drawer:has(.mina-detail)");
    await expect(
      mobileDetails.getByRole("heading", { name: "report.csv" }),
    ).toBeVisible();
    await expect(page).toHaveURL(base + "/browser/" + bucket);
    await button("预览", mobileDetails).click();
    await expect(grid.getByRole("cell", { name: "00123" })).toBeVisible();
    await expect(page.getByRole("region", { name: "文本预览" })).toHaveCSS(
      "border-top-width",
      "0px",
    );
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      390,
    );
    await shot("text-csv-mobile-" + theme);
  }
  await page.setViewportSize(desktopViewport);
  pass("双主题文本、源码高亮、CSV/TSV、Markdown、编码、截断、下载及请求取消");

  await goto("/manage/policies");
  await button("创建策略").click();
  const invalidPolicy = page.getByLabel("策略 JSON", { exact: true });
  await invalidPolicy.fill('{\n  "Version":,\n}');
  await expect(page.getByText(/JSON 格式错误 · 第 2 行/)).toBeVisible();
  await shot("invalid-policy");
  await button("关闭窗口").click();
  await button("继续编辑").click();
  await expect(invalidPolicy).toHaveValue(/Version/);
  await button("关闭窗口").click();
  await button("确认放弃").click();
  await expect(dialog()).toHaveCount(0);
  pass("策略错误定位、取消关闭保留编辑和确认放弃");
  // Management CRUD via visible controls, with API checks only for verification and cleanup.
  await goto("/manage/users");
  await button("创建用户").click();
  await dialog().getByLabel("用户名", { exact: true }).fill(user);
  await dialog()
    .getByLabel("初始密码", { exact: true })
    .fill("test-only-v2-password");
  await shot("create-user");
  await button("创建用户", dialog()).click();
  await expect(row(user)).toBeVisible();
  assert.ok((await api("/users")).some((u) => u.name === user));
  await goto("/manage/policies");
  await button("创建策略").click();
  await dialog().getByLabel("名称", { exact: true }).fill(policy);
  const doc = {
    Version: "2012-10-17",
    Statement: [
      {
        Effect: "Allow",
        Action: ["s3:ListBucket"],
        Resource: ["arn:aws:s3:::" + bucket],
      },
      {
        Effect: "Allow",
        Action: ["s3:GetObject"],
        Resource: ["arn:aws:s3:::" + bucket + "/*"],
      },
    ],
  };
  await dialog()
    .getByLabel("策略 JSON", { exact: true })
    .fill(JSON.stringify(doc, null, 2));
  await shot("policy-editor");
  await page.route(
    "**/api/v1/manage/policies/" + policy,
    (r) =>
      r.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ error: "测试保存失败" }),
      }),
    { times: 1 },
  );
  await button("保存策略", dialog()).click();
  await expect(dialog().getByRole("alert")).toHaveText("测试保存失败");
  await expect(dialog().getByLabel("策略 JSON")).toHaveValue(
    JSON.stringify(doc, null, 2),
  );
  await shot("save-failed");
  await button("保存策略", dialog()).click();
  await expect(row(policy)).toBeVisible();
  await button("查看 JSON", row("readonly")).click();
  await expect(
    dialog().getByRole("heading", { name: "查看内置策略" }),
  ).toBeVisible();
  await expect(dialog().getByLabel("策略 JSON")).toHaveAttribute(
    "readonly",
    "",
  );
  await expect(button("保存策略", dialog())).toHaveCount(0);
  await button("关闭", dialog()).click();
  pass("保存失败保留输入并成功重试、内置策略只读");
  await goto("/manage/users");
  await button("管理策略", row(user)).click();
  await choose(dialog().getByLabel("策略", { exact: true }), policy);
  await shot("user-policy");
  await button("附加策略", dialog()).click();
  await expect(dialog().getByText("已附加策略", { exact: true })).toBeVisible();
  await expect(button("附加策略", dialog())).toBeDisabled();
  await expect(button("撤销关联", dialog())).toBeEnabled();
  await button("关闭", dialog()).click();
  await expect(row(user)).toContainText(policy);
  await button("停用", row(user)).click();
  await shot("disable-user");
  await button("确认停用", dialog()).click();
  await expect(row(user)).toContainText("已停用");
  await button("启用", row(user)).click();
  await button("确认启用", dialog()).click();
  await goto("/manage/groups");
  await button("创建组").click();
  await dialog().getByLabel("组名", { exact: true }).fill(group);
  await expect(button("创建组", dialog())).toBeDisabled();
  await dialog().getByRole("searchbox").fill(user);
  await dialog().getByRole("checkbox", { name: user, exact: true }).check();
  await shot("create-group");
  await button("创建组", dialog()).click();
  await expect(row(group)).toBeVisible();
  await button("管理成员", row(group)).click();
  await expect(
    dialog().getByRole("cell", { name: user, exact: true }),
  ).toBeVisible();
  await shot("group-members");
  await expect(dialog().locator("thead th")).toHaveText([
    "用户名",
    "来源",
    "状态",
    "操作",
  ]);
  await button(
    "移除",
    dialog().getByRole("row").filter({ hasText: user }),
  ).click();
  await expect(dialog().getByLabel("成员", { exact: true })).toHaveValue(user);
  await shot("remove-member");
  await button("移除成员", dialog()).click();
  await expect(
    dialog().getByText("此组暂无成员。", { exact: true }),
  ).toBeVisible();
  await button("关闭", dialog()).click();
  assert.deepEqual((await api("/groups/" + group)).members || [], []);
  await button("管理成员", row(group)).click();
  await button("添加成员", dialog()).click();
  await choose(dialog().getByLabel("成员", { exact: true }), user);
  await shot("add-member");
  await button("添加成员", dialog()).click();
  await expect(
    dialog().getByRole("cell", { name: user, exact: true }),
  ).toBeVisible();
  await button("关闭", dialog()).click();
  pass("用户创建、策略编辑与关联、启停、创建组、移除和添加成员");
  await goto("/manage/keys");
  await button("生成密钥").click();
  await dialog()
    .getByLabel("名称", { exact: true })
    .fill("v2-key-" + suffix);
  await shot("create-key");
  await button("生成密钥", dialog()).click();
  await expect(
    dialog().getByLabel("Secret Key", { exact: true }),
  ).not.toHaveValue("");
  accessKey = await dialog()
    .getByLabel("Access Key", { exact: true })
    .inputValue();
  assert.ok(accessKey);
  await page.keyboard.press("Escape");
  await expect(dialog()).toBeVisible();
  await button("复制 Access Key", dialog()).click();
  await expect(dialog().getByText("Access Key · 已复制")).toBeVisible();
  await expect(dialog().getByText("Secret Key · 已复制")).toHaveCount(0);
  await button("已保存，关闭", dialog()).click();
  await expect(page.getByLabel("Secret Key")).toHaveCount(0);
  await button("撤销", row("v2-key-" + suffix)).click();
  await shot("revoke-key");
  await button("确认撤销", dialog()).click();
  assert.equal(
    (await api("/keys")).some((k) => k.accessKey === accessKey),
    false,
  );
  accessKey = "";
  pass("访问密钥创建、秘密值仅显示一次、撤销");
  await goto("/manage/buckets/" + bucket);
  const draftField = page.getByLabel("策略 JSON", { exact: true });
  await draftField.fill('{"Statement":[]}');
  await page.getByRole("tab", { name: "版本控制" }).click();
  await expect(page.getByText("已启用", { exact: true })).toBeVisible();
  await button("暂停版本控制").click();
  await shot("versioning");
  await button("暂停版本控制", dialog()).click();
  await expect(dialog()).toHaveCount(0);
  assert.equal(
    (await api("/buckets/" + bucket + "/versioning")).status,
    "Suspended",
  );
  await page.getByRole("tab", { name: "访问策略" }).click();
  await expect(draftField).toHaveValue('{"Statement":[]}');
  await draftField.fill("");
  const bucketPolicy = {
    Version: "2012-10-17",
    Statement: [
      {
        Effect: "Allow",
        Principal: "*",
        Action: "s3:GetObject",
        Resource: "arn:aws:s3:::" + bucket + "/public/*",
      },
    ],
  };
  await page
    .getByLabel("策略 JSON", { exact: true })
    .fill(JSON.stringify(bucketPolicy));
  await button("预览 JSON").click();
  await expect(dialog().locator("pre")).toContainText("Statement");
  await button("关闭", dialog()).click();
  await expect(page.getByLabel("策略 JSON", { exact: true })).toHaveValue(
    JSON.stringify(bucketPolicy),
  );
  await button("保存桶策略").click();
  await button("保存", dialog()).click();
  await expect(dialog()).toHaveCount(0);
  assert.ok(
    (await api("/buckets/" + bucket + "/policy")).policy.includes("public"),
  );
  await page.getByLabel("策略 JSON", { exact: true }).fill("");
  await expect(button("保存桶策略")).toBeDisabled();
  await button("移除策略").click();
  await expect(dialog()).toContainText(bucket);
  await button("确认移除", dialog()).click();
  await expect(dialog()).toHaveCount(0);
  pass("存储桶版本控制和匿名访问策略保存");
  // Both-theme page screenshots and dark surface audit; actual media pixels are excluded.
  for (const theme of ["vallum", "abyssus"]) {
    await setTheme(theme);
    for (const [route, key] of [
      ["/browser", "buckets"],
      ["/browser/" + bucket, "objects"],
      ["/manage/overview", "overview"],
      ["/manage/users", "users"],
      ["/manage/groups", "groups"],
      ["/manage/policies", "policies"],
      ["/manage/keys", "keys"],
      ["/manage/config", "config"],
      ["/manage/buckets/" + bucket, "bucket-config"],
      ["/license", "license"],
    ]) {
      await goto(route);
      if (key === "overview") {
        const summary = page.locator(".v2-overview-metrics");
        await expect(summary.locator(":scope > .mi-card")).toHaveCount(4);
        const grid = await summary.boundingBox();
        const title = await page.locator(".mina-heading").boundingBox();
        assert.equal(grid.x, title.x);
        assert.equal(grid.width, title.width);
        assert.ok(grid.y > title.y + title.height);
      }
      if (key === "bucket-config") {
        await expect(
          page.getByRole("heading", { name: "匿名访问策略", exact: true }),
        ).toBeVisible();
        await expect(
          page.getByRole("heading", { name: "版本控制", exact: true }),
        ).toHaveCount(0);
        assert.equal(
          (await page.locator(".mina-editor-frame").boundingBox()).width,
          720,
        );
        assert.ok(
          (await page.getByLabel("策略 JSON", { exact: true }).boundingBox())
            .height >= 160,
        );
      }
      if (key === "license")
        assert.equal(
          (
            await page
              .locator(".v2-license-table tbody tr")
              .first()
              .boundingBox()
          ).height,
          80,
        );
      const active = {
        buckets: "存储桶",
        objects: "存储桶",
        overview: "系统管理",
        users: "访问管理",
        groups: "访问管理",
        policies: "访问管理",
        keys: "访问管理",
        config: "系统管理",
        "bucket-config": "存储桶",
        license: "系统管理",
      }[key];
      await checkWorkspace(active);
      if (key === "buckets") {
        const card = page.locator(".mi-resource-card").first();
        const box = await card.boundingBox();
        const grid = await page
          .locator(".mina-directory .mi-card-grid")
          .boundingBox();
        assert.ok(Math.abs(box.width * 3 + 32 - grid.width) < 1);
        await expect(card).toHaveClass(/mi-card-flat/);
        await expect(card).toHaveCSS("border-radius", "3px");
        await expect(card).toHaveCSS("border-top-width", "1px");
        assert.equal(await card.getByRole("link").count(), 1);
      }
      if (["users", "groups", "keys"].includes(key)) {
        const refresh = await button("刷新").boundingBox();
        const create = await page.locator(".v2-access-create").boundingBox();
        assert.equal(refresh.width, 72);
        assert.equal(refresh.height, 40);
        assert.equal(create.width, 88);
        assert.equal(create.height, 40);
        assert.equal(create.x - refresh.x - refresh.width, 8);
        assert.equal(create.x + create.width, 1408);
        const subtab = page.getByRole("tab", { selected: true });
        await expect(subtab).toHaveAttribute("data-state", "active");
        await expect(subtab).toHaveAttribute("aria-controls", /.+/);
        const bounds = await subtab.boundingBox();
        assert.ok(bounds.height >= 32 && bounds.width >= 14);
      }
      await shot(key + "-" + theme);
      if (
        [
          "buckets",
          "users",
          "groups",
          "keys",
          "config",
          "overview",
          "license",
          "objects",
        ].includes(key)
      ) {
        if (key === "objects") await openDetails("tone.wav");
        if (key === "objects") await shot("details-" + theme);
        await page.setViewportSize(compactViewport);
        await checkWorkspace(active);
        if (["users", "groups", "keys"].includes(key)) {
          const refresh = await button("刷新").boundingBox();
          const create = await page.locator(".v2-access-create").boundingBox();
          assert.equal(create.width, 88);
          assert.equal(refresh.width, 72);
          assert.equal(create.x + create.width, 1248);
          assert.equal(create.x - refresh.x - refresh.width, 8);
        }
        if (key === "objects") {
          const rightEdge = (compactViewport.width + 1152) / 2;
          await expect
            .poll(async () => {
              const bounds = await page
                .locator(".v2-object-details")
                .boundingBox();
              return Math.round(bounds.x + bounds.width);
            })
            .toBe(rightEdge);
          const inspector = await page
            .locator(".v2-object-details")
            .boundingBox();
          assert.equal(inspector.width, 320);
          assert.equal(inspector.x + inspector.width, rightEdge);
        }
        await shot((key === "objects" ? "details" : key) + "-compact-" + theme);
        await page.setViewportSize(desktopViewport);
      }
      if (theme === "abyssus") {
        const white = await page.evaluate(() =>
          Array.from(
            document.querySelectorAll(
              "main,nav,section,aside,button,input,textarea",
            ),
          )
            .filter((e) => {
              const b = e.getBoundingClientRect(),
                c = getComputedStyle(e);
              return (
                b.width * b.height > 10000 &&
                [
                  "rgb(255, 255, 255)",
                  "rgb(252, 251, 248)",
                  "rgb(248, 247, 242)",
                ].includes(c.backgroundColor)
              );
            })
            .map((e) => e.className),
        );
        assert.deepEqual(white, []);
      }
    }
    await openAppearance();
    await expect(more).toHaveAttribute("aria-current", "true");
    await checkWorkspace("更多");
    await shot("appearance-" + theme);
    await page.setViewportSize(compactViewport);
    await checkWorkspace("更多");
    await shot("appearance-compact-" + theme);
    await page.keyboard.press("Escape");
    await page.setViewportSize(desktopViewport);
  }
  pass("浅色/深色全页面截图与深色白块检查");
  // Failure recovery and permissions: denied account cannot use management writes or object upload.
  await page.route(
    "**/api/v1/manage/users",
    (r) =>
      r.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ error: "测试加载失败" }),
      }),
    { times: 1 },
  );
  await goto("/manage/users");
  await expect(page.getByText("无法加载内容", { exact: true })).toBeVisible();
  await shot("load-failed");
  await button("重试").click();
  await expect(row(user)).toBeVisible();
  const limited = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    }),
    lp = await limited.newPage();
  await lp.goto(base + "/login");
  await lp.locator("#accessKey").fill(user);
  await lp.locator("#secretKey").fill("test-only-v2-password");
  await lp.locator("#do-login").click();
  await lp.waitForURL("**/browser*");
  await expect(lp.locator("#acknowledge-confirm")).toBeVisible();
  await lp.locator("#acknowledge-confirm").click();
  await lp.goto(base + "/browser/" + bucket);
  await expect(
    lp.getByRole("button", { name: "tone.wav", exact: true }),
  ).toBeVisible();
  await expect(
    lp.getByRole("button", { name: "上传", exact: true }),
  ).toBeDisabled();
  await lp.goto(base + "/manage/users");
  await expect(
    lp.getByRole("button", { name: "创建用户", exact: true }),
  ).toHaveCount(0);
  await expect(lp.getByText("没有访问权限", { exact: true })).toBeVisible();
  await lp.screenshot({ path: path.join(output, "permission-denied.png") });
  const limitedNav = lp.getByRole("navigation", { name: "主导航" });
  await expect(
    limitedNav.getByRole("link", { name: "系统管理" }),
  ).toHaveAttribute("href", "/license");
  await limitedNav.getByRole("button", { name: "访问管理" }).click();
  assert.deepEqual(await lp.getByRole("menuitem").allTextContents(), [
    "访问密钥",
  ]);
  await limited.close();
  pass("加载失败重试与受限账户权限");

  const bucketPrefix = "v2-bucket-grid-" + suffix;
  const addGridBuckets = async (start, end) => {
    await Promise.all(
      Array.from({ length: end - start }, async (_, offset) => {
        const name = bucketPrefix + "-" + (start + offset);
        await client.makeBucket(name);
        createdBuckets.push(name);
      }),
    );
  };
  const cards = page.locator(
    ".mina-directory .mi-card-grid > .mi-resource-card",
  );
  const workspaceScroll = page.locator(".v2-workspace-content");
  const assertNoHorizontalOverflow = async () => {
    const overflow = await cards.first().evaluate((card) => {
      const overflowing = [];
      for (let node = card; node; node = node.parentElement) {
        if (node.scrollWidth > node.clientWidth)
          overflowing.push(node.className);
      }
      return overflowing;
    });
    assert.deepEqual(overflow, []);
  };
  // These fixtures were created outside the console. AccountInfo can
  // return a cached bucket list until the next S3 refresh.
  const checkGridCount = async (count) => {
    await expect(async () => {
      if ((await cards.count()) !== count) await button("刷新").click();
      await expect(cards).toHaveCount(count, { timeout: 800 });
    }).toPass({ timeout: 8000 });
  };
  await addGridBuckets(0, 4);
  await goto("/browser");
  await page.getByLabel("筛选存储桶").fill(bucketPrefix);
  await checkGridCount(4);
  for (const theme of ["vallum", "abyssus"]) {
    await setTheme(theme);
    for (const [width, height, rows] of [
      [1536, 768, 2],
      [1440, 900, 2],
      [1280, 720, 2],
    ]) {
      await page.setViewportSize({ width, height });
      await assertNoHorizontalOverflow();
      assert.equal(
        await cards.evaluateAll(
          (items) => new Set(items.map((card) => card.offsetTop)).size,
        ),
        rows,
      );
      assert.equal(
        await workspaceScroll.evaluate(
          (node) => node.scrollHeight - node.clientHeight,
        ),
        0,
      );
      await shot("bucket-grid-" + width + "-" + theme);
    }
  }
  await addGridBuckets(4, 13);
  await goto("/browser");
  await page.getByLabel("筛选存储桶").fill(bucketPrefix);
  await checkGridCount(13);
  await assertNoHorizontalOverflow();
  assert.ok(
    await workspaceScroll.evaluate(
      (node) => node.scrollHeight > node.clientHeight,
    ),
  );
  await cards.last().scrollIntoViewIfNeeded();
  assert.ok(await workspaceScroll.evaluate((node) => node.scrollTop > 0));
  await expect(cards.last()).toBeInViewport();
  await page.setViewportSize({ width: 390, height: 844 });
  await assertNoHorizontalOverflow();
  await expect
    .poll(() =>
      cards.evaluateAll(
        (items) => new Set(items.map((card) => card.offsetTop)).size,
      ),
    )
    .toBe(13);
  await page.setViewportSize(desktopViewport);
  pass("四张卡片跨桌面尺寸自动换行，无横向滚动；多行卡片随工作区纵向滚动");

  const navigationBucket = "v2-navigation-" + suffix;
  await client.makeBucket(navigationBucket);
  createdBuckets.push(navigationBucket);
  await Promise.all(
    Array.from({ length: 24 }, (_, i) =>
      client.putObject(
        navigationBucket,
        "row-" + i + ".txt",
        Buffer.from("nav"),
      ),
    ),
  );
  await page.setViewportSize({ width: 1280, height: 720 });
  await goto("/browser/" + navigationBucket);
  const workspace = page.locator(".v2-workspace");
  const list = page.locator(".v2-file-records");
  await expect(button("row-23.txt")).toBeVisible();
  await list.evaluate((node) => (node.scrollTop = 160));
  const scroll = await list.evaluate((node) => node.scrollTop);
  assert.ok(scroll > 0, "object list must be scrollable");
  const layout = async () => ({
    workspace: await workspace.boundingBox(),
    title: await page.locator(".v2-breadcrumb").boundingBox(),
    scroll: await list.evaluate((node) => node.scrollTop),
  });
  const before = await layout();
  assert.deepEqual(before.workspace, { x: 0, y: 64, width: 1280, height: 656 });
  await expect(menuLink("存储桶")).toHaveAttribute("aria-current", "page");
  await access.focus();
  await page.keyboard.press("Enter");
  await expect(access).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("menuitem")).toHaveCount(4);
  assert.deepEqual(await layout(), before);
  await shot("navigation-access-1280");
  await expect(menuItem("用户")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(menuItem("用户组")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(access).toBeFocused();
  await expect(access).toHaveAttribute("aria-expanded", "false");
  await access.click();
  await menuItem("用户").hover();
  await expect(access).toHaveAttribute("aria-expanded", "true");
  await page.mouse.click(3, 260);
  await expect(access).toHaveAttribute("aria-expanded", "false");
  await more.click();
  await expect(more).toHaveAttribute("aria-expanded", "true");
  const menu = page.getByRole("menu", { name: "更多" });
  await expect(menu).toBeInViewport({ ratio: 1 });
  assert.deepEqual(await layout(), before);
  await shot("navigation-more-1280");
  assert.deepEqual(await menu.getByRole("menuitem").allTextContents(), [
    "外观设置",
    "使用文档",
    "退出登录",
  ]);
  await menuItem("使用文档").hover();
  await expect(more).toHaveAttribute("aria-expanded", "true");
  await page.mouse.click(3, 260);
  await expect(more).toHaveAttribute("aria-expanded", "false");
  assert.deepEqual(await layout(), before);

  const navigate = async (name, ending, current = name) => {
    await menuLink(name).click();
    await expect(page).toHaveURL(base + ending);
    await expect(nav.locator("[aria-current]")).toHaveText(current);
  };
  await expect(page.locator(".v2-files thead")).toBeVisible();
  await openDetails("row-4.txt");
  const desktopDetail = page.locator(".v2-object-details");
  await expect(desktopDetail).toBeVisible();
  const properties = desktopDetail.locator(".v2-object-properties");
  await properties.getByText("对象属性", { exact: true }).click();
  await expect(properties.getByText("ETag", { exact: true })).toBeVisible();
  const inspectorHeader = await desktopDetail.locator("header").boundingBox();
  const cellHeader = await page.locator(".v2-files thead").boundingBox();
  const pagination = await page
    .locator(".v2-object-list > .v2-table-caption")
    .boundingBox();
  await list.evaluate((node) => {
    node.scrollTop = 200;
  });
  assert.deepEqual(
    await desktopDetail.locator("header").boundingBox(),
    inspectorHeader,
  );
  assert.deepEqual(
    await page.locator(".v2-files thead").boundingBox(),
    cellHeader,
  );
  assert.deepEqual(
    await page.locator(".v2-object-list > .v2-table-caption").boundingBox(),
    pagination,
  );
  assert.equal(
    await properties.evaluate((node) => getComputedStyle(node).overflowY),
    "auto",
  );
  await button("关闭对象详情").click();

  await navigate("系统管理", "/manage/overview");
  const systemTabs = page.getByRole("tablist", { name: "系统管理" });
  const systemTab = (name) =>
    systemTabs.getByRole("tab", { name, exact: true });
  const tabsBox = await systemTabs.boundingBox();
  assert.ok(tabsBox.y > (await page.locator(".mina-heading").boundingBox()).y);
  await button("更多操作", page.locator(".v2-management-overview")).click();
  await menuItem("存储桶配置").click();
  await expect(page).toHaveURL(base + "/manage/buckets/" + navigationBucket);
  await expect(menuLink("存储桶")).toHaveAttribute("aria-current", "page");
  await navigate("存储桶", "/browser");
  const card = page.locator(".mi-resource-card").filter({
    has: page.getByRole("link", { name: navigationBucket, exact: true }),
  });
  await button("配置 " + navigationBucket, card).click();
  await expect(page).toHaveURL(base + "/manage/buckets/" + navigationBucket);
  const draft = page.getByLabel("策略 JSON", { exact: true });
  await draft.fill('{"Statement":[]}');
  await expect(page.getByText("草稿尚未保存")).toBeVisible();
  await page.goBack();
  await button("继续编辑", page.getByRole("alertdialog")).click();
  await expect(page).toHaveURL(base + "/manage/buckets/" + navigationBucket);
  await expect(draft).toHaveValue('{"Statement":[]}');
  await page.goBack();
  await button("确认放弃", page.getByRole("alertdialog")).click();
  await expect(page).toHaveURL(base + "/browser");
  pass("后退取消保留策略草稿，确认后返回原列表");
  await card.click({ position: { x: 24, y: 76 } });
  await expect(page).toHaveURL(base + "/browser/" + navigationBucket);
  await page.goBack();
  await card
    .getByRole("link", { name: navigationBucket, exact: true })
    .press("Enter");
  await expect(page).toHaveURL(base + "/browser/" + navigationBucket);
  await page.goBack();
  await card.getByRole("link", { name: navigationBucket }).click();
  await expect(page).toHaveURL(base + "/browser/" + navigationBucket);
  await navigate("存储桶", "/browser");
  await navigate("系统管理", "/manage/overview");
  await button("更多操作", page.locator(".v2-management-overview")).click();
  await menuItem("存储桶配置").click();
  await expect(page).toHaveURL(base + "/manage/buckets");
  await navigate("系统管理", "/manage/overview");
  await systemTab("系统配置").click();
  await expect(page).toHaveURL(base + "/manage/config");
  await expect(systemTab("系统配置")).toHaveAttribute("aria-selected", "true");
  const settingsTabsBox = await systemTabs.boundingBox();
  assert.deepEqual(settingsTabsBox, tabsBox);
  await systemTab("许可证").click();
  await expect(page).toHaveURL(base + "/license");
  await expect(systemTab("许可证")).toHaveAttribute("aria-selected", "true");
  assert.deepEqual(await systemTabs.boundingBox(), settingsTabsBox);
  await expect(menuLink("系统管理")).toHaveAttribute("aria-current", "page");
  await page.goBack();
  await expect(systemTab("系统配置")).toHaveAttribute("aria-selected", "true");
  await page.goForward();
  await expect(systemTab("许可证")).toHaveAttribute("aria-selected", "true");
  await systemTab("概览").click();
  await button("更多操作", page.locator(".v2-management-overview")).click();
  await menuItem("访问管理").click();
  await expect(page).toHaveURL(base + "/manage/users");
  pass("系统标签、桶配置快捷入口、整卡点击、键盘操作及独立配置入口");
  for (const [name, route] of [
    ["用户", "users"],
    ["用户组", "groups"],
    ["策略", "policies"],
    ["访问密钥", "keys"],
  ]) {
    await access.click();
    await navigate(name, "/manage/" + route, "访问管理");
    await expect(access).toHaveAttribute("aria-expanded", "false");
    await access.click();
    await expect(menuItem(name)).toContainText("当前");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(access).toBeFocused();
  }
  const accessTabs = page.getByRole("tablist", { name: "访问管理" });
  await accessTabs.getByRole("tab", { name: "组", exact: true }).click();
  await expect(
    accessTabs.getByRole("tab", { name: "组", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await accessTabs.getByRole("tab", { name: "用户", exact: true }).click();
  await expect(page).toHaveURL(base + "/manage/users");
  await accessTabs.getByRole("tab", { name: "策略", exact: true }).click();
  await expect(
    accessTabs.getByRole("tab", { name: "策略", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(access).toHaveAttribute("aria-current", "page");
  await openAppearance();
  await expect(page.locator(".mina-appearance")).toBeVisible();
  await page.goBack();
  await expect(page.locator(".mina-appearance")).toHaveCount(0);
  await page.goForward();
  await expect(page.locator(".mina-appearance")).toBeVisible();
  await expect(more).toHaveAttribute("aria-current", "true");
  await more.click();
  await expect(menuItem("外观设置")).toContainText("当前");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(page.locator(".mina-appearance")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".mina-appearance")).toHaveCount(0);
  await more.click();
  const docs = "https://docs.min.io/community/minio-object-store/index.html";
  await context.route(docs, (route) =>
    route.fulfill({ body: "Documentation" }),
  );
  const popup = page.waitForEvent("popup");
  await menuLink("使用文档").click();
  const docPage = await popup;
  await expect(docPage).toHaveURL(docs);
  await docPage.close();
  await expect(more).toHaveAttribute("aria-expanded", "false");
  pass("桌面所有导航入口、权限、高亮、前进后退、键盘和滚动稳定");
  const sourcePrefix = "data-bin/b-recorder/2026/11/15/27372839/";
  const siblingPrefix = "data-bin/archive/";
  for (const key of [
    sourcePrefix + "source.wav",
    siblingPrefix + "archived.wav",
    "data-bin/incoming/new.wav",
    "data-bin/not-a-folder.txt",
    "data-bin/archive/nested/other.wav",
    "data-bin/审阅 文件/demo.txt",
  ]) {
    await client.putObject(navigationBucket, key, Buffer.from("breadcrumbs"));
  }
  const route = (key) =>
    "/browser/" + navigationBucket + "/" + encodeURIComponent(key);
  const crumb = () => button("同级目录");
  const popover = page.locator(
    ".mi-popover:has(.mina-siblings), .mi-menu[role=menu]",
  );
  const chooseSibling = async (mobile) => {
    await goto(route(sourcePrefix));
    await expect(button("source.wav")).toBeVisible();
    const loadingNotice = await page.evaluateHandle(() => {
      const state = { shown: false };
      const observer = new MutationObserver((mutations) => {
        for (const mutation of mutations) {
          for (const node of mutation.addedNodes) {
            if (node.textContent?.includes("正在读取同级目录"))
              state.shown = true;
          }
        }
      });
      observer.observe(document.body, {
        childList: true,
        subtree: true,
      });
      return { state, observer };
    });
    await crumb().click();
    await button("切换层级").click();
    await button("3 · b-recorder").click();
    await expect(button("archive", popover)).toBeVisible();
    assert.equal(
      await loadingNotice.evaluate(({ state, observer }) => {
        observer.disconnect();
        return state.shown;
      }),
      false,
    );
    await loadingNotice.dispose();
    await expect(button("b-recorder", popover)).toHaveAttribute(
      "aria-current",
      "true",
    );
    await expect(button("incoming", popover)).toBeVisible();
    await expect(button("not-a-folder.txt", popover)).toHaveCount(0);
    await expect(button("nested", popover)).toHaveCount(0);
    await expect(page).toHaveURL(base + route(sourcePrefix));
    const box = await popover.boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= page.viewportSize().width);
    assert.ok(box.y >= 0 && box.y + box.height <= page.viewportSize().height);
    if (!mobile) {
      await button("archive", popover).press("Home");
      await expect(button("切换层级", popover)).toBeFocused();
      await page.keyboard.press("ArrowDown");
      await expect(button("archive", popover)).toBeFocused();
      await page.keyboard.press("ArrowDown");
      await expect(button("b-recorder", popover)).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(crumb()).toBeFocused();
      await expect(popover).toHaveCount(0);
      await crumb().click();
      await expect(button("archive", popover)).toBeVisible();
      await page.mouse.click(2, 100);
      await expect(popover).toHaveCount(0);
      await crumb().click();
    }
    await expect(popover).toHaveCSS("opacity", "1");
    await shot(
      "siblings-" +
        page.viewportSize().width +
        "-" +
        (await page.locator("html").getAttribute("data-theme")),
    );
    await button("archive", popover).click();
    await expect(page).toHaveURL(base + route(siblingPrefix));
    await expect(button("archived.wav")).toBeVisible();
    await expect(crumb()).toBeVisible();
    await expect(popover).toHaveCount(0);
    if (!mobile) {
      const ancestor = page
        .getByRole("navigation", { name: "当前位置" })
        .getByRole("button", { name: "data-bin", exact: true });
      await ancestor.click();
      await expect(page).toHaveURL(base + route("data-bin/"));
      await expect(button("archive/")).toBeVisible();
      await expect(popover).toHaveCount(0);
      await button("archive/").click();
      await expect(page).toHaveURL(base + route(siblingPrefix));
      await expect(button("archived.wav")).toBeVisible();
    }
    if (mobile) {
      await expect(
        page.locator(".v2-files .v2-file-secondary").first(),
      ).toBeVisible();
      await page
        .getByRole("button", {
          name: "查看对象详情 " + siblingPrefix + "archived.wav",
        })
        .click();
      await expect(page.locator(".mi-drawer:has(.mina-detail)")).toBeVisible();
      await expect
        .poll(async () => {
          const rect = await page
            .locator(".mi-drawer:has(.mina-detail)")
            .boundingBox();
          return Math.round(rect.y + rect.height);
        })
        .toBe(page.viewportSize().height);
      await button("更多对象操作").click();
      await expect(menuItem("分享")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(button("更多对象操作")).toBeFocused();
      await expect(page.locator(".mi-drawer:has(.mina-detail)")).toBeVisible();
      await button("更多对象操作").click();
      await menuItem("分享").click();
      await expect(dialog().getByLabel("分享链接")).not.toHaveValue("");
      await expect
        .poll(async () => {
          const rect = await dialog().boundingBox();
          return Math.round(rect.y + rect.height);
        })
        .toBe(page.viewportSize().height);
      await close();
      await expect(page.locator(".mi-drawer:has(.mina-detail)")).toBeVisible();
      await shot(
        "details-" +
          page.viewportSize().width +
          "-" +
          (await page.locator("html").getAttribute("data-theme")),
      );
      await button("关闭对象详情").click();
    }
    await expect(
      page
        .getByRole("navigation", { name: "当前位置" })
        .getByRole("link", { name: "存储桶" }),
    ).toHaveCount(0);
    if (mobile) await button("打开导航").click();
    await (mobile ? menuItem("存储桶") : menuLink("存储桶")).click();
    await expect(page).toHaveURL(base + "/browser");
    await expect(popover).toHaveCount(0);
  };
  const editPrefix = async (mobile, theme) => {
    await goto(route(sourcePrefix));
    const address = page.locator(".v2-object-address");
    const before = await address.boundingBox();
    await expect(address.locator(".mi-breadcrumb [aria-current]")).toHaveText(
      "27372839",
    );
    await expect(button("上级路径")).toBeVisible();
    await button("编辑路径").click();
    const input = page.getByRole("combobox", { name: "对象前缀" });
    await expect(input).toBeFocused();
    await expect(input).toHaveValue(sourcePrefix);
    assert.deepEqual(await address.boundingBox(), before);
    const suggestion = (name) =>
      page.getByRole("option", { name, exact: true });
    await input.fill("data-bin/not-a-");
    await expect(page.getByText("没有匹配的目录")).toBeVisible();
    await input.fill("data-bin/ar");
    await expect(suggestion(siblingPrefix)).toBeVisible();
    await expect(suggestion("data-bin/archive/nested/")).toHaveCount(0);
    await expect(page).toHaveURL(base + route(sourcePrefix));
    await shot("prefix-edit-" + page.viewportSize().width + "-" + theme);
    if (mobile) {
      await suggestion(siblingPrefix).click();
    } else {
      await input.press("ArrowDown");
      await expect(suggestion(siblingPrefix)).toHaveAttribute(
        "aria-selected",
        "true",
      );
      await input.press("Enter");
    }
    await expect(page).toHaveURL(base + route(siblingPrefix));
    await expect(button("archived.wav")).toBeVisible();
    await button("编辑路径").click();
    await input.fill("data-bin/审阅");
    await expect(suggestion("data-bin/审阅 文件/")).toBeVisible();
    await input.press("Escape");
    await expect(button("编辑路径")).toBeFocused();
    await expect(page).toHaveURL(base + route(siblingPrefix));
    await button("编辑路径").click();
    await input.fill("data-bin/审阅 文件");
    await input.press("Enter");
    await expect(page).toHaveURL(base + route("data-bin/审阅 文件/"));
    await expect(button("demo.txt")).toBeVisible();
  };
  const longName = "record-12-" + "long-file-name-".repeat(7) + ".wav";
  await Promise.all(
    Array.from({ length: 56 }, (_, index) =>
      client.putObject(
        navigationBucket,
        sourcePrefix +
          (index === 12
            ? longName
            : "record-" + String(index).padStart(2, "0") + ".wav"),
        Buffer.from("test recording"),
      ),
    ),
  );
  const motion = (trigger) =>
    trigger.evaluate(async (control) => {
      const layout = document.querySelector(".v2-object-layout");
      const table = layout.querySelector(".v2-file-records");
      const workspace = layout.closest(".v2-browser");
      const measure = () => ({
        width: table.getBoundingClientRect().width,
        x: layout.querySelector(".v2-object-details")?.getBoundingClientRect()
          .x,
        scroll: table.scrollTop,
      });
      const before = measure();
      control.click();
      await new Promise(requestAnimationFrame);
      layout.getBoundingClientRect();
      const animation = layout
        .getAnimations()
        .find((item) => item.transitionProperty === "grid-template-columns");
      const resize = workspace
        .getAnimations()
        .find((item) => item.transitionProperty === "max-width");
      if (!animation || !resize)
        throw new Error(
          "Expected synchronized workspace and details transitions",
        );
      for (const transition of [animation, resize]) {
        transition.pause();
        transition.currentTime = 100;
      }
      const middle = measure();
      const timing = animation.effect.getTiming();
      for (const transition of [animation, resize]) transition.finish();
      return {
        before,
        middle,
        duration: timing.duration,
        easing: getComputedStyle(layout).transitionTimingFunction,
      };
    });
  const inspectDetails = async (theme) => {
    await goto(route(sourcePrefix));
    const filter = page.getByRole("searchbox", { name: "筛选对象" });
    await filter.fill("record-");
    const fileRow = row(longName);
    const fileName = button(longName, fileRow);
    await expect(desktopDetail).toHaveCount(0);
    await expect(button("详情", fileRow)).toBeHidden();
    await fileRow.hover();
    await expect(button("试听", fileRow)).toBeVisible();
    await expect(button("详情", fileRow)).toBeVisible();
    await expect(fileRow.getByRole("checkbox")).not.toBeChecked();
    assert.match(
      await fileRow.evaluate((node) => getComputedStyle(node).backgroundColor),
      /\/ 0\.48\)$/,
    );
    await shot("object-list-hover-1280-" + theme);
    await fileName.click();
    await expect(dialog()).toBeVisible();
    await expect(desktopDetail).toHaveCount(0);
    await button("关闭", dialog()).click();
    await expect(fileName).toBeFocused();
    await button("详情", fileRow).click();
    await expect(desktopDetail).toBeVisible();
    await expect(
      desktopDetail.getByRole("heading", { name: longName }),
    ).toBeVisible();
    await expect(page).toHaveURL(base + route(sourcePrefix));
    await expect(fileRow.getByRole("checkbox")).not.toBeChecked();
    await button("关闭对象详情").click();
    await expect(desktopDetail).toHaveCount(0);
    await expect(fileName).toBeFocused();
    await filter.focus();
    await filter.hover();
    await expect(button("详情", fileRow)).toBeHidden();
    await button(longName, fileRow).focus();
    await expect(button("详情", fileRow)).toBeVisible();
    await filter.focus();
    await fileRow.getByRole("checkbox").check();
    await expect(fileRow.getByRole("checkbox")).toBeChecked();
    await expect(button("试听", fileRow)).toBeVisible();
    await expect(button("详情", row("record-13.wav"))).toHaveCount(0);
    await expect(desktopDetail).toHaveCount(0);
    const collapsed = await list.boundingBox();
    await shot("object-browser-closed-1280-" + theme);
    const openListWidth = collapsed.width + 128 - 336;
    const opening = await motion(button("详情", fileRow));
    assert.equal(opening.duration, 200);
    assert.equal(opening.easing, "ease-out");
    assert.equal(opening.before.width, collapsed.width);
    assert.ok(
      opening.middle.width < collapsed.width &&
        opening.middle.width > openListWidth,
    );
    assert.equal(opening.middle.scroll, opening.before.scroll);
    assert.ok(opening.before.scroll > 0);
    await expect
      .poll(async () => (await list.boundingBox()).width)
      .toBe(openListWidth);
    const inspector = await desktopDetail.boundingBox();
    const listPanel = await page.locator(".v2-object-list").boundingBox();
    assert.equal(inspector.width, 320);
    assert.ok(opening.middle.x > inspector.x);
    assert.equal(inspector.x - listPanel.x - listPanel.width, 16);
    const nameLayout = await fileRow.evaluate((item) => {
      const style = (node) => getComputedStyle(node);
      const cells = item.querySelectorAll("td");
      const label = item.querySelector(".v2-file-label");
      const file = label.parentElement;
      return {
        rowHeight: item.getBoundingClientRect().height,
        font: [style(file).fontSize, style(file).fontWeight, style(file).color],
        dateColor: style(cells[2]).color,
        sizeColor: style(cells[3]).color,
        sizeAlignment: style(cells[3]).textAlign,
        truncated: label.scrollWidth > label.clientWidth,
        timeWidth: cells[2].getBoundingClientRect().width,
      };
    });
    assert.equal(nameLayout.rowHeight, 42);
    assert.deepEqual(nameLayout.font.slice(0, 2), ["14px", "400"]);
    assert.equal(nameLayout.dateColor, nameLayout.sizeColor);
    assert.notEqual(nameLayout.font[2], nameLayout.dateColor);
    assert.equal(nameLayout.sizeAlignment, "right");
    assert.equal(nameLayout.truncated, true);
    assert.ok(nameLayout.timeWidth >= 190);
    const flat = await desktopDetail.evaluate((panel) => ({
      border: getComputedStyle(panel).borderTopWidth,
      radius: getComputedStyle(panel).borderRadius,
      sameBackground:
        getComputedStyle(panel).backgroundColor ===
        getComputedStyle(panel.closest(".v2-console")).backgroundColor,
    }));
    assert.deepEqual(flat, {
      border: "0px",
      radius: "0px",
      sameBackground: true,
    });
    await shot("object-browser-open-1280-" + theme);
    const closing = await motion(button("关闭对象详情"));
    assert.equal(closing.duration, 200);
    assert.equal(closing.easing, "ease-out");
    assert.ok(
      closing.middle.width > closing.before.width &&
        closing.middle.width < collapsed.width,
    );
    assert.ok(closing.middle.x > inspector.x);
    assert.equal(closing.middle.scroll, opening.before.scroll);
    await expect(desktopDetail).toHaveCount(0);
    assert.equal((await list.boundingBox()).width, collapsed.width);
    assert.equal(
      await list.evaluate((node) => node.scrollTop),
      opening.before.scroll,
    );
    await expect(filter).toHaveValue("record-");
    await expect(fileRow.getByRole("checkbox")).toBeChecked();
    await expect(button("上传")).toBeEnabled();
    await button("批量操作").click();
    await expect(menuItem("下载")).toBeEnabled();
    await expect(menuItem("删除")).toBeEnabled();
    await page.keyboard.press("Escape");
    await expect(popover).toHaveCount(0);

    await page.emulateMedia({ reducedMotion: "reduce" });
    await button("详情", fileRow).click();
    await expect(desktopDetail).toBeVisible();
    assert.equal(
      await page
        .locator(".v2-object-layout")
        .evaluate((node) => node.getAnimations().length),
      0,
    );
    await button("关闭对象详情").click();
    assert.equal(await desktopDetail.count(), 0);
    await page.emulateMedia({ reducedMotion: "no-preference" });
  };
  const shortPrefix = "geometry/four/";
  await Promise.all(
    Array.from({ length: 4 }, (_, index) =>
      client.putObject(
        navigationBucket,
        shortPrefix + `sample-${index}.txt`,
        Buffer.from("test"),
      ),
    ),
  );
  const verifyObjectWorkspace = async (theme, viewport) => {
    await page.setViewportSize(viewport);
    const panel = page.locator(".v2-object-list");
    const header = page.locator(".v2-files thead");
    const footer = panel.locator(".v2-table-caption");
    const address = page.locator(".v2-object-address");
    const toolbar = page.locator(".v2-object-toolbar");
    const files = list.locator(".v2-file-name");
    const assertBounds = async (opened) => {
      const width = opened ? 1152 : 1024;
      const x = (viewport.width - width) / 2;
      assert.deepEqual(await bar.boundingBox(), {
        x: 0,
        y: 0,
        width: viewport.width,
        height: 64,
      });
      for (const control of [address, toolbar]) {
        const bounds = await control.boundingBox();
        assert.deepEqual([bounds.x, bounds.width], [x, width]);
      }
      const bounds = await panel.boundingBox();
      assert.deepEqual(bounds, {
        x,
        y: 182,
        width: opened ? 816 : 1024,
        height: viewport.height - 32 - 182,
      });
      if (opened) {
        const inspector = await desktopDetail.boundingBox();
        assert.deepEqual([inspector.x, inspector.width], [x + 832, 320]);
      }
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth),
        viewport.width,
      );
      assert.equal(
        await list.evaluate((node) => node.scrollWidth - node.clientWidth),
        0,
      );
      const dimensions = await workspace
        .locator(".v2-workspace-content")
        .evaluate((node) => [node.scrollHeight, node.clientHeight]);
      assert.equal(dimensions[0], dimensions[1]);
    };

    for (const [path, count, first] of [
      ["geometry/empty/", 0, ""],
      [shortPrefix, 4, "sample-0.txt"],
      [sourcePrefix, 57, "record-00.wav"],
    ]) {
      await goto(route(path));
      await expect(files).toHaveCount(count);
      await expect(footer.locator(".v2-file-totals")).toContainText(
        `${count} 个对象 · `,
      );
      await assertBounds(false);
      const pathEnd = await page.locator(".v2-breadcrumb").boundingBox();
      const edit = await button("编辑路径").boundingBox();
      assert.ok(edit.x >= pathEnd.x + pathEnd.width - 1);
      const footerBox = await footer.boundingBox();
      assert.equal(footerBox.height, 49);
      assert.equal(footerBox.y + footerBox.height, viewport.height - 32);
      assert.equal(await list.evaluate((node) => node.scrollTop), 0);
      await expect(button("上一页")).toBeDisabled();
      await expect(button("下一页")).toBeDisabled();
      const checkbox = page.getByRole("checkbox", { name: "选择全部对象" });
      assert.equal(
        await checkbox.evaluate((node) => getComputedStyle(node).accentColor),
        await button("上传").evaluate(
          (node) => getComputedStyle(node).backgroundColor,
        ),
      );
      if (!count) {
        await expect(
          page.getByText("此路径暂无对象", { exact: true }),
        ).toBeVisible();
        await shot(`object-layout-${viewport.width}-${theme}-empty`);
        continue;
      }
      if (count === 4) {
        const flatStyle = await panel.evaluate((node) => {
          const style = getComputedStyle(node);
          const [header, body, footer] = node.querySelectorAll(
            "thead, tbody, .v2-table-caption",
          );
          return {
            outerBorder: style.borderWidth,
            backgrounds: [node, header, body, footer].map(
              (region) => getComputedStyle(region).backgroundColor,
            ),
            dividers: [
              getComputedStyle(header).borderBottomWidth,
              getComputedStyle(body.rows[0]).borderBottomWidth,
              getComputedStyle(footer).borderTopWidth,
            ],
          };
        });
        assert.deepEqual(flatStyle, {
          outerBorder: "0px",
          backgrounds: Array(4).fill("rgba(0, 0, 0, 0)"),
          dividers: ["1px", "1px", "1px"],
        });
      }
      await openDetails(first);
      await assertBounds(true);
      await expect(
        row(first).getByRole("button", { name: first, exact: true }),
      ).toBeEnabled();
      await expect(button("详情", row(first))).toBeEnabled();
      await expect(button("批量操作", footer)).toBeEnabled();
      await expect(footer.locator(".v2-file-selection")).toContainText(
        "已选 1 项",
      );
      assert.equal((await footer.boundingBox()).y, footerBox.y);
      const headerBounds = await header.boundingBox();
      const columns = (group, cells) =>
        group.locator(cells).evaluateAll((nodes) =>
          nodes.map((node) => {
            const { x, width } = node.getBoundingClientRect();
            return [x, width];
          }),
        );
      assert.deepEqual(
        await columns(header, "th"),
        await columns(row(first), "td"),
      );
      const scroll = await list.evaluate((node) => {
        node.scrollTop = 240;
        return node.scrollTop;
      });
      assert.equal(scroll, count === 4 ? 0 : 240);
      assert.deepEqual(await header.boundingBox(), headerBounds);
      assert.equal((await footer.boundingBox()).y, footerBox.y);
      await shot(`object-layout-${viewport.width}-${theme}-${count}`);
      await button("关闭对象详情").click();
      await expect(desktopDetail).toHaveCount(0);
      await assertBounds(false);
      assert.equal(await list.evaluate((node) => node.scrollTop), scroll);
      assert.equal((await footer.boundingBox()).y, footerBox.y);

      if (count > 50) {
        const pageSize = page.getByLabel("每页显示数量");
        const pageNumber = page.getByLabel("跳转页码");
        await choose(pageSize, "50");
        await expect(files).toHaveCount(50);
        if (viewport.width === 1280 && theme === "abyssus") {
          await openRowPreview("record-49.wav");
          const previewScroll = await list.evaluate((node) => node.scrollTop);
          assert.ok(previewScroll > 0);
          await button("关闭", dialog()).click();
          await expect(dialog()).toHaveCount(0);
          await expect(pageNumber).toHaveText("1");
          assert.equal(
            await list.evaluate((node) => node.scrollTop),
            previewScroll,
          );
        }
        await list.evaluate((node) => (node.scrollTop = 240));
        await button("下一页").click();
        await expect(pageNumber).toHaveText("2");
        await expect(files).toHaveCount(7);
        assert.equal(await list.evaluate((node) => node.scrollTop), 0);
        assert.equal((await footer.boundingBox()).y, footerBox.y);
        await button("上一页").click();
        await expect(pageNumber).toHaveText("1");
        await expect(files).toHaveCount(50);
        await choose(pageNumber, "2");
        await expect(files).toHaveCount(7);
      }
    }
  };
  for (const theme of ["vallum", "abyssus"]) {
    await page.setViewportSize(compactViewport);
    await setTheme(theme);
    await inspectDetails(theme);
    await verifyObjectWorkspace(theme, compactViewport);
    await verifyObjectWorkspace(theme, { width: 2048, height: 1006 });
    await page.setViewportSize(compactViewport);
    await chooseSibling(false);
    await editPrefix(false, theme);
    await page.setViewportSize({ width: 390, height: 844 });
    await chooseSibling(true);
    await editPrefix(true, theme);
    await button("打开导航").click();
    await menuItem("存储桶").click();
    await expect(page).toHaveURL(base + "/browser");
    const bucketCards = page.locator(".mina-directory .mi-card-grid");
    const card = bucketCards.locator(".mi-resource-card").first();
    const configBox = await card
      .getByRole("button", { name: /^配置 / })
      .boundingBox();
    const browseBox = await card.getByRole("link").boundingBox();
    assert.ok(configBox.x >= browseBox.x + browseBox.width);
    assert.equal(await bucketCards.evaluate((node) => node.scrollWidth), 358);
    await shot("buckets-mobile-" + theme);
    await goto("/manage/users");
    const tabs = page.getByRole("tablist", { name: "访问管理" });
    await tabs.getByRole("tab", { name: "组", exact: true }).click();
    await expect(page).toHaveURL(base + "/manage/groups");
    await tabs.getByRole("tab", { name: "用户", exact: true }).click();
    await expect(page).toHaveURL(base + "/manage/users");
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      390,
    );
    await shot("users-mobile-" + theme);
    await tabs.getByRole("tab", { name: "策略", exact: true }).click();
    const policyFilter = page.getByRole("searchbox", { name: "筛选策略管理" });
    await policyFilter.fill("no-such-policy");
    await expect(page.getByText("没有匹配的条目")).toBeVisible();
    await policyFilter.fill("readonly");
    await button("查看 JSON", row("readonly")).click();
    await expect(dialog()).toBeVisible();
    await close();
  }
  await page.setViewportSize({ width: 320, height: 600 });
  await chooseSibling(true);
  await goto("/browser/" + navigationBucket);
  const bucketPicker = button("切换存储桶");
  await bucketPicker.press("Enter");
  await expect(button(navigationBucket, popover)).toHaveAttribute(
    "aria-current",
    "true",
  );
  await button(bucket, popover).click();
  await expect(page).toHaveURL(base + "/browser/" + bucket);
  await expect(button("tone.wav")).toBeVisible();
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    320,
  );
  await page.setViewportSize(desktopViewport);
  pass("双主题桌面和移动同级目录、回桶列表、底部详情和管理标签");
  pass(
    "双主题 1280×720 详情收起与展开、长文件名、滑入滑出、滚动和减少动态效果",
  );
  pass("双主题 1280×720 和 2048×1006 空、短、长对象列表与固定表头页脚及翻页");

  pass("双主题桌面和移动路径编辑、真实目录补全、键盘、取消及中文空格前缀");

  const signingOut = await browser.newPage({
    hasTouch: true,
    viewport: desktopViewport,
  });
  await signingOut.goto(base + "/login");
  await signingOut.locator("#accessKey").fill(env.MINIO_ROOT_USER);
  await signingOut.locator("#secretKey").fill(env.MINIO_ROOT_PASSWORD);
  await signingOut.locator("#do-login").click();
  await signingOut.locator("#acknowledge-confirm").click();
  await signingOut.getByRole("button", { name: "更多", exact: true }).tap();
  await signingOut
    .getByRole("menuitem", { name: "退出登录", exact: true })
    .click();
  await expect(signingOut).toHaveURL(base + "/login");
  await expect(
    signingOut.getByRole("navigation", { name: "主导航" }),
  ).toHaveCount(0);
  await signingOut.close();
  pass("更多菜单退出登录并返回独立登录布局");
  assert.deepEqual(errors, []);
  pass("无浏览器运行时异常");
  fs.writeFileSync(
    path.join(output, "report.json"),
    JSON.stringify(
      { status: "passed", base, checks, screenshots: shots.length, shots },
      null,
      2,
    ),
  );
  console.log(
    "PASS complete v2 acceptance: " +
      checks.length +
      " checks; " +
      shots.length +
      " screenshots",
  );
} catch (e) {
  await page
    .screenshot({ path: path.join(output, "failure.png"), fullPage: true })
    .catch(() => {});
  fs.writeFileSync(path.join(output, "failure.txt"), String(e));
  throw e;
} finally {
  await api("/associations", "POST", { policy, user, remove: true }).catch(
    () => {},
  );
  await api("/groups/" + group, "PUT", { member: user, remove: true }).catch(
    () => {},
  );
  await api("/users/" + user, "DELETE").catch(() => {});
  await api("/policies/" + policy, "DELETE").catch(() => {});
  if (accessKey) await api("/keys/" + accessKey, "DELETE").catch(() => {});
  for (const b of createdBuckets) {
    try {
      const all = [];
      for await (const o of client.listObjects(b, "", true, {
        IncludeVersion: true,
      }))
        all.push({ name: o.name, versionId: o.versionId });
      if (all.length) await client.removeObjects(b, all);
      await client.removeBucket(b);
    } catch (e) {
      console.error("Test resource cleanup failed:", b, e.message);
    }
  }
  await browser.close();
}
