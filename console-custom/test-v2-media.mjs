#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
// End-to-end test against an explicitly selected isolated or deployed instance.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import https from "node:https";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const repo = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const require = createRequire(
  path.join(repo, ".local/console-workspace/web-app/package.json"),
);
const { Client } = require("minio");
const { chromium, expect } = require("@playwright/test");
const output = path.join(repo, ".local/audio-tests");
fs.mkdirSync(output, { recursive: true, mode: 0o700 });
const env = Object.fromEntries(
  fs
    .readFileSync(
      process.env.MINIO_TEST_ENV ||
        path.join(repo, ".local/design-sync-test/env"),
      "utf8",
    )
    .split("\n")
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => {
      const p = line.indexOf("=");
      return [line.slice(0, p), line.slice(p + 1)];
    }),
);
const base = process.env.MINIO_TEST_CONSOLE || "http://127.0.0.1:19101";
const s3 = new URL(process.env.MINIO_TEST_S3 || "http://127.0.0.1:19100");
const ca =
  s3.protocol === "https:"
    ? fs.readFileSync(
        process.env.MINIO_TEST_CA ||
          path.join(
            os.homedir(),
            ".local/share/minio-prod/config/certs/ca.crt",
          ),
      )
    : undefined;
const client = new Client({
  endPoint: s3.hostname,
  port: Number(s3.port),
  useSSL: s3.protocol === "https:",
  accessKey: env.MINIO_ROOT_USER,
  secretKey: env.MINIO_ROOT_PASSWORD,
  ...(s3.protocol === "https:"
    ? { transportAgent: new https.Agent({ ca }) }
    : {}),
});
if (
  !["19101", "19201"].includes(new URL(base).port) ||
  !["19100", "19200"].includes(s3.port) ||
  s3.hostname !== "127.0.0.1" ||
  new URL(base).hostname !== "127.0.0.1"
)
  throw new Error("Media stress tests require the isolated instance");
const bucket = `audio-preview-test-${Date.now()}`;
const names = [];
let browser;
const errors = [];

function wav(seconds = 3) {
  const rate = 16000,
    samples = rate * seconds;
  const b = Buffer.alloc(44 + samples * 2);
  b.write("RIFF");
  b.writeUInt32LE(36 + samples * 2, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36);
  b.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++)
    b.writeInt16LE(
      Math.round(
        16000 *
          (0.2 + 0.8 * Math.sin((Math.PI * 6 * i) / samples) ** 2) *
          Math.sin((2 * Math.PI * 1000 * i) / rate),
      ),
      44 + i * 2,
    );
  return b;
}
async function put(name, data, type) {
  await client.putObject(bucket, name, data, { "Content-Type": type });
  names.push(name);
}

try {
  await client.makeBucket(bucket, "us-east-1");
  await client.setBucketVersioning(bucket, { Status: "Enabled" });
  const wave = wav();
  fs.writeFileSync(path.join(output, "tone.wav"), wave);
  const filename = "tone space + 汉字.WAV";
  await put(filename, wave, "application/octet-stream");
  await put("corrupt.wav", Buffer.from("not an audio stream"), "audio/wav");
  await put("long.wav", wav(601), "audio/wav");
  // A valid header with a large payload exercises the metadata size guard.
  const oversized = Buffer.alloc(64 * 1024 * 1024 + 1024);
  wave.copy(oversized, 0, 0, 44);
  oversized.writeUInt32LE(oversized.length - 8, 4);
  oversized.writeUInt32LE(oversized.length - 44, 40);
  await put("oversized.wav", oversized, "audio/wav");
  await put(
    "image.png",
    fs.readFileSync(
      path.join(
        repo,
        ".local/console-workspace/web-app/tests/uploads/internode.png",
      ),
    ),
    "image/png",
  );
  await put(
    "document.pdf",
    fs.readFileSync(
      path.join(
        repo,
        ".local/console-workspace/web-app/tests/uploads/file1.pdf",
      ),
    ),
    "application/pdf",
  );
  const formats = [
    ["mp3", "audio/mpeg"],
    ["flac", "audio/flac"],
    ["ogg", "audio/ogg"],
    ["opus", "audio/ogg"],
    ["m4a", "audio/mp4"],
    ["aac", "audio/aac"],
  ];
  const longFiles = [];
  if (process.env.TEST_FFMPEG)
    for (const ext of ["flac", "mp3"]) {
      const file = "long." + ext;
      const target = path.join(output, file);
      execFileSync(process.env.TEST_FFMPEG, [
        "-loglevel",
        "error",
        "-y",
        "-f",
        "lavfi",
        "-i",
        "sine=frequency=440:sample_rate=16000:duration=605",
        target,
      ]);
      await put(
        file,
        fs.readFileSync(target),
        ext === "mp3" ? "audio/mpeg" : "audio/flac",
      );
      longFiles.push(file);
    }
  const testFormats = [];
  for (const [ext, mime] of formats) {
    const target = path.join(output, `tone.${ext}`);
    if (process.env.TEST_FFMPEG)
      execFileSync(process.env.TEST_FFMPEG, [
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-i",
        path.join(output, "tone.wav"),
        target,
      ]);
    if (fs.existsSync(target)) {
      await put(`tone.${ext}`, fs.readFileSync(target), mime);
      testFormats.push([ext, mime]);
    }
  }
  const video = path.join(output, "video.mp4");
  if (process.env.TEST_FFMPEG)
    execFileSync(process.env.TEST_FFMPEG, [
      "-hide_banner",
      "-loglevel",
      "error",
      "-y",
      "-f",
      "lavfi",
      "-i",
      "color=c=blue:s=160x120:d=1",
      "-pix_fmt",
      "yuv420p",
      video,
    ]);
  const hasVideo = fs.existsSync(video);
  if (hasVideo) await put("video.mp4", fs.readFileSync(video), "video/mp4");
  const cache = path.join(os.homedir(), ".cache/ms-playwright");
  const installed = fs
    .readdirSync(cache)
    .filter((name) => /^chromium-\d+$/.test(name))
    .sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]));
  const executablePath =
    process.env.MINIO_TEST_BROWSER ||
    installed
      .map((name) => path.join(cache, name, "chrome-linux64/chrome"))
      .find((p) => fs.existsSync(p));
  browser = await chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
  });
  const page = await browser.newPage({
    ignoreHTTPSErrors: true,
    viewport: { width: 1440, height: 900 },
  });
  page.on("console", (message) => {
    if (
      /appearance-init|inline script/i.test(message.text()) &&
      /Content Security Policy|Refused to execute/i.test(message.text())
    )
      errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(base, { waitUntil: "networkidle" });
  await page.locator("#accessKey").fill(env.MINIO_ROOT_USER);
  await page.locator("#secretKey").fill(env.MINIO_ROOT_PASSWORD);
  await page.locator("#do-login").click();
  await page.waitForURL("**/browser*");
  await page.waitForLoadState("networkidle");
  await expect(page.locator("#acknowledge-confirm")).toBeVisible();
  if (await page.locator("#acknowledge-confirm").isVisible())
    await page.locator("#acknowledge-confirm").click();
  async function open(name) {
    await page.goto(`${base}/browser/${bucket}`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name, exact: true }).click();
    await expect(page.locator(".mi-dialog, .v2-preview").first()).toBeVisible();
  }
  const spec = page.locator(".ma-workbench canvas.ma-spec");
  const frame = page.locator(".mi-dialog:has(.ma-analysis)");
  await open(filename);
  await expect(spec).toBeVisible({ timeout: 20000 });
  assert.equal(await page.locator("audio").evaluate((e) => e.paused), true);
  await expect(page.locator(".v2-preview")).toHaveCount(0);
  await expect(frame.locator("aside")).toBeVisible();
  const bounds = await frame.boundingBox();
  const initialCanvas = await spec.elementHandle();
  const waveBox = await page
    .locator('canvas[aria-label="音频波形"]')
    .boundingBox();
  await page.mouse.move(waveBox.x + 60, waveBox.y + 20);
  await page.mouse.down();
  await page.mouse.move(waveBox.x + 240, waveBox.y + 20, { steps: 10 });
  await page.mouse.up();
  assert.ok(await initialCanvas.evaluate((el) => el.isConnected));
  await page.getByRole("button", { name: "试听选区" }).click();
  await expect
    .poll(() => page.locator("audio").evaluate((e) => e.currentTime))
    .toBeGreaterThan(0);
  await page.getByRole("button", { name: "分析参数", exact: true }).click();
  await expect(frame.locator("aside")).toHaveCount(0);
  assert.deepEqual(await frame.boundingBox(), bounds);
  assert.ok(await initialCanvas.evaluate((el) => el.isConnected));
  for (const [width, height] of [
    [1280, 720],
    [390, 844],
    [320, 640],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(spec).toBeVisible();
    if (width < 700) await expect(frame).toHaveCSS("height", height + "px");
    await expect
      .poll(() => frame.evaluate((e) => e.scrollWidth - e.clientWidth))
      .toBeLessThanOrEqual(1);
    await page.screenshot({
      path: path.join(output, "workbench-" + width + ".png"),
    });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  console.log(
    "PASS Mina Audio workbench, selection playback, native parameter sidebar, responsive bounds",
  );
  if (testFormats.length) {
    for (const [ext] of testFormats) {
      await open(`tone.${ext}`);
      await page.waitForFunction(
        () =>
          !!document.querySelector("audio") &&
          (document.querySelector("audio").readyState >= 1 ||
            !!document.querySelector("audio").error),
      );
      const supported = await page.locator("audio").evaluate((e) => !e.error);
      if (supported) {
        await expect(spec).toBeVisible({ timeout: 20000 });
        await page.locator("audio").evaluate(async (e) => {
          e.volume = 0;
          await e.play();
          e.pause();
        });
        console.log(`PASS ${ext}: browser playback and waveform`);
      } else {
        await expect(page.getByRole("alert")).toContainText("音频无法播放");
        console.log(
          `PASS ${ext}: browser codec unavailable; download fallback shown`,
        );
      }
    }
  }
  for (const file of ["long.wav", "oversized.wav", ...longFiles]) {
    await open(file);
    await expect(spec).toBeVisible({ timeout: 20000 });
    const original = await spec.elementHandle();
    const audio = await page.locator("audio").elementHandle();
    const overview = page.locator(".ma-overview");
    const box = await overview.boundingBox();
    for (const ratio of [0.5, 0.12]) {
      const worker = page.waitForEvent("worker", { timeout: 15000 });
      await page.mouse.click(box.x + box.width * ratio, box.y + box.height / 2);
      await worker;
      await expect
        .poll(() => audio.evaluate((el) => el.currentTime / el.duration))
        .toBeCloseTo(ratio, 1);
      const time = await audio.evaluate((el) => el.currentTime);
      await expect
        .poll(async () => {
          const labels = await page.locator(".ma-axis span").allTextContents();
          return labels.some((s) => Math.abs(parseFloat(s) - time) < 2);
        })
        .toBe(true);
      await expect(page.locator(".ma-empty")).toHaveCount(0, {
        timeout: 20000,
      });
      await expect(spec).toBeVisible();
      assert.ok(await original.evaluate((el) => el.isConnected));
      assert.ok(await audio.evaluate((el) => el.isConnected));
      assert.deepEqual(await overview.boundingBox(), box);
    }
    console.log("PASS window seek", file);
  }
  await open("corrupt.wav");
  await expect(page.getByRole("alert")).toContainText("音频无法播放");
  console.log("PASS corrupt audio download fallback");
  await page.route("**/objects/download?**", (route) =>
    route.fulfill({ status: 403, body: "Forbidden" }),
  );
  await open(filename);
  await expect(page.getByRole("alert")).toContainText("音频无法播放");
  await page.unroute("**/objects/download?**");
  console.log("PASS denied audio read: permission error fallback");

  await open("image.png");
  await expect(page.locator(".v2-image-stage img")).toBeVisible();
  await open("document.pdf");
  await expect(page.locator(".react-pdf__Page canvas").first()).toBeVisible({
    timeout: 20000,
  });
  if (hasVideo) {
    await open("video.mp4");
    await expect(page.locator("video")).toBeVisible();
  }
  console.log("PASS image, PDF and video preview regression");
  assert.deepEqual(errors, [], "unexpected browser exceptions");
} catch (error) {
  if (browser) {
    const page = browser.contexts()[0]?.pages()[0];
    if (page) {
      await page
        .screenshot({
          animations: "disabled",
          path: path.join(output, "failure.png"),
          fullPage: true,
        })
        .catch(() => {});
      fs.writeFileSync(
        path.join(output, "failure.txt"),
        `${error.stack}\n${await page.locator("body").innerText()}\nBrowser errors: ${JSON.stringify(errors)}`,
      );
    }
  }
  throw error;
} finally {
  await browser?.close();
  // Remove every version, including delete markers, belonging to this test bucket.
  const versions = [];
  for await (const object of client.listObjects(bucket, "", true, {
    IncludeVersion: true,
  }))
    versions.push({ name: object.name, versionId: object.versionId });
  if (versions.length) await client.removeObjects(bucket, versions);
  await client.removeBucket(bucket);
  console.log("PASS temporary test objects, versions and bucket removed");
}
