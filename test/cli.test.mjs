import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, rmdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../bin/cache-receipt.mjs", import.meta.url));

function run(args, input) {
  return spawnSync(process.execPath, [cli, ...args], { input, encoding: "utf-8", timeout: 10000 });
}

test("the CLI accepts stdin and returns a JSON receipt", () => {
  const result = run(["--format", "json"], "Cache not found for input keys: linux-node\n");
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).outcome, "reported_miss");
});

test("the CLI accepts a file path and an explicit primary key", (context) => {
  const root = mkdtempSync(path.join(tmpdir(), "cache-receipt-"));
  const file = path.join(root, "cache step.log");
  context.after(() => {
    rmSync(file, { force: true });
    rmdirSync(root);
  });
  writeFileSync(file, "Cache hit for restore-key: linux-node-older\nCache restored from key: linux-node-older\n");
  const result = run(["--format=json", "--primary", "linux-node-current", file]);
  assert.equal(result.status, 0, result.stderr);
  const receipt = JSON.parse(result.stdout);
  assert.equal(receipt.outcome, "restored");
  assert.equal(receipt.match, "fallback");
  assert.equal(receipt.primaryKey, "linux-node-current");
  assert.equal(receipt.matchedKey, "linux-node-older");
});

test("the CLI rejects invalid input before emitting a receipt", () => {
  for (const [args, input] of [
    [["--format=xml"], ""],
    [["one.log", "two.log"], ""],
    [[], Buffer.from([0xff, 0xfe])],
    [[], Buffer.alloc(1048577, "x")],
  ]) {
    const result = run(args, input);
    assert.equal(result.status, 2, result.stderr);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /^cache-receipt:/);
  }
});

test("the JSON stays valid when key text includes runner command markers", () => {
  const key = "cache::example##[status]";
  const result = run(["--format=json", "--primary", key], `Cache restored from key: ${key}\n`);
  assert.equal(result.status, 0, result.stderr);
  assert.ok(!result.stdout.includes("::"));
  assert.ok(!result.stdout.includes("##["));
  assert.equal(JSON.parse(result.stdout).matchedKey, key);
});
