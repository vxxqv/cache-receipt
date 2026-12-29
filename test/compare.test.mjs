import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeCacheLog } from "../web/receipt.mjs";
import { compareReceipts, snapshot } from "../web/compare.mjs";

const restored = analyzeCacheLog("Cache restored from key: private", {primaryKey: "private"});
const miss = analyzeCacheLog("Cache not found for input keys: private");
const failure = analyzeCacheLog("Failed to restore: private");

test("loss and gain require explicit evidence on both sides", () => {
  for (const negative of [miss, failure]) {
    assert.equal(compareReceipts(restored, negative).change, "restore_lost");
    assert.equal(compareReceipts(negative, restored).change, "restore_gained");
    assert.equal(compareReceipts(miss, negative).change, "neither_restored");
  }
  assert.equal(compareReceipts(restored, restored).change, "both_restored");
});

test("lookup, selection, conflicting and unrecognized excerpts never imply a change", () => {
  for (const excerpt of ["Lookup only - skipping download", "Cache hit for: private",
    "Cache restored successfully\nFailed to restore: private", ""]) {
    const uncertain = analyzeCacheLog(excerpt);
    for (const other of [restored, miss, failure, uncertain]) {
      assert.equal(compareReceipts(uncertain, other).change, "inconclusive");
      assert.equal(compareReceipts(other, uncertain).change, "inconclusive");
    }
  }
});

test("comparison snapshots contain no keys or raw evidence", () => {
  assert.deepEqual(snapshot(restored), { outcome: "restored", match: "exact" });
  assert.deepEqual(compareReceipts(snapshot(restored), miss), {
    schemaVersion: 1, change: "restore_lost", baseline: snapshot(restored),
    current: { outcome: "reported_miss", match: "unknown" },
  });
});
