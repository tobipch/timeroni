// Lighthouse performance check (mobile) against a running production server.
// Usage: node scripts/lighthouse.mjs [url]. Runs 3 times and checks the median score >= 0.9.
// Lighthouse is pinned here and run via npx so its large dependency tree stays out of the app.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const S_VERSION = "13.6.0";
const N_RUNS = 3;
const N_MIN_SCORE = 0.9;
const sUrl = process.argv[2] ?? "http://localhost:3000/";
const sDir = mkdtempSync(path.join(tmpdir(), "lighthouse-"));

// The Christmas popup would count as the largest paint. The check measures the everyday start, so on
// 25 December (UTC, as on CI) Chrome runs in a time zone where it is the 24th or the 26th.
const now = new Date();
const bChristmas = now.getUTCMonth() === 11 && now.getUTCDate() === 25;
const env = bChristmas ? { ...process.env, TZ: now.getUTCHours() < 12 ? "Etc/GMT+12" : "Pacific/Kiritimati" } : process.env;

const aScores = [];
for (let i = 0; i < N_RUNS; i++) {
  const sOut = path.join(sDir, `run-${i}.json`);
  execFileSync(
    "npx",
    [
      "--yes",
      `lighthouse@${S_VERSION}`,
      sUrl,
      "--only-categories=performance",
      "--form-factor=mobile",
      "--chrome-flags=--headless=new --no-sandbox",
      "--output=json",
      `--output-path=${sOut}`,
      "--quiet",
    ],
    { stdio: "inherit", env },
  );
  const report = JSON.parse(readFileSync(sOut, "utf8"));
  const nScore = report.categories.performance.score;
  const sMetrics = ["largest-contentful-paint", "total-blocking-time", "cumulative-layout-shift"]
    .map((sKey) => `${sKey}=${report.audits[sKey].displayValue}`)
    .join(" ");
  console.log(`run ${i + 1}: performance ${nScore} ${sMetrics}`);
  aScores.push(nScore);
}
const nMedian = [...aScores].sort((a, b) => a - b)[Math.floor(N_RUNS / 2)];
console.log(`median performance score: ${nMedian} (minimum ${N_MIN_SCORE})`);
if (nMedian < N_MIN_SCORE) process.exit(1);
