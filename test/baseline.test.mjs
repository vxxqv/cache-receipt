import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../bin/cache-receipt.mjs", import.meta.url));
const fallback = fileURLToPath(new URL("../examples/fallback.log", import.meta.url));
function run(args, input = "Cache not found for input keys: secret") {
  return spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", input, timeout: 10000 });
}

test("exit 1 is opt-in and requires a confirmed loss", () => {
  const args = ["--baseline", fallback];
  assert.equal(run(args).status, 0);
  const gated = [...args, "--fail-on-loss"];
  const result = run(gated);
  assert.equal(result.status, 1);
  assert.match(result.stdout, /Baseline · Restored · fallback/);
  assert.doesNotMatch(result.stdout, /secret|cache-receipt-linux/);
  for (const input of ["", "Lookup only - skipping download", "Cache restored successfully"]) {
    assert.equal(run(gated, input).status, 0);
  }
});

test("baseline and current keys are evaluated independently and withheld", () => {
  const report = run(["--format=json", "--baseline", fallback, "--baseline-primary", "baseline-key",
    "--primary", "new-key", "-"], "Cache restored from key: new-key");
  assert.equal(report.status, 0, report.stderr);
  assert.doesNotMatch(report.stdout, /baseline-key|new-key|cache-receipt-linux/);
  const { baseline, current, change } = JSON.parse(report.stdout);
  assert.equal(baseline.match, "fallback");
  assert.equal(current.match, "exact");
  assert.equal(change, "both_restored");
});

test("invalid comparison arguments fail before generating any output", () => {
  for (const args of [["--fail-on-loss"], ["--baseline-primary", "key"], ["--baseline", "-"],
    ["--baseline", fallback, "--baseline-primary", " invalid"]]) {
    const result = run(args);
    assert.equal(result.status, 2);
    assert.equal(result.stdout, "");
  }
});
