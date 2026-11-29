import assert from "node:assert/strict";
import { test } from "node:test";
import { analyzeCacheLog, MAX_LOG_BYTES } from "../web/receipt.mjs";

test("reports exact only with a matching resolved primary and terminal key", () => {
  const log = [
    "2026-11-29T08:31:52.1159273Z ##[group]Run actions/cache/restore@v6",
    "2026-11-29T08:31:52.1159281Z ##[endgroup]",
    "2026-11-29T08:31:53.081022Z Cache hit for: npm-linux-new",
    "2026-11-29T08:31:53.930481Z Cache restored successfully",
    "2026-11-29T08:31:53.930482Z Cache restored from key: npm-linux-new",
  ].join("\r\n");
  assert.deepEqual(analyzeCacheLog(log, { primaryKey: "npm-linux-new" }), {
    schemaVersion: 1,
    outcome: "restored",
    match: "exact",
    primaryKey: "npm-linux-new",
    matchedKey: "npm-linux-new",
    evidence: [
      { line: 1, kind: "step_start", text: "Run actions/cache" },
      { line: 3, kind: "selection_observed", text: "Cache hit reported" },
      { line: 4, kind: "restore_completed", text: "Cache restored successfully" },
      { line: 5, kind: "restored", text: "Cache restored from key" },
    ],
    evidenceTruncated: false,
  });
  assert.equal(analyzeCacheLog(log).match, "unknown");
});

test("preserves explicit fallback and handles historical generic hit text", () => {
  const confirmed = analyzeCacheLog([
    "Cache hit for restore-key: npm-linux-old",
    "Cache restored from key: npm-linux-old",
  ].join("\n"));
  assert.equal(confirmed.outcome, "restored");
  assert.equal(confirmed.match, "fallback");
  assert.equal(confirmed.matchedKey, "npm-linux-old");
  assert.equal(confirmed.evidence[0].kind, "fallback_selected");

  const historical = analyzeCacheLog([
    "Run actions/cache/restore@v4.2.0",
    "Cache hit for: npm-linux-new",
    "Cache restored from key: npm-linux-old",
  ].join("\n"), { primaryKey: "npm-linux-new" });
  assert.equal(historical.outcome, "restored");
  assert.equal(historical.match, "fallback");
  assert.equal(historical.matchedKey, "npm-linux-old");
});

test("distinguishes lookup-only and selected-only from restore", () => {
  const lookup = analyzeCacheLog([
    "Cache hit for: npm-linux-new",
    "Lookup only - skipping download",
    "Cache found and can be restored from key: npm-linux-new",
  ].join("\n"), { primaryKey: "npm-linux-new" });
  assert.equal(lookup.outcome, "lookup_only");
  assert.equal(lookup.match, "exact");

  const selected = analyzeCacheLog("Cache hit for: npm-linux-new");
  assert.equal(selected.outcome, "selection_observed");
  assert.equal(selected.match, "unknown");
  assert.equal(selected.matchedKey, null);
  const fallback = analyzeCacheLog("Cache hit for restore-key: npm-linux-old");
  assert.equal(fallback.outcome, "selection_observed");
  assert.equal(fallback.match, "fallback");
  assert.equal(fallback.matchedKey, "npm-linux-old");
});

test("preserves reported misses and reserves failure precedence for explicit restore errors", () => {
  const ordinary = analyzeCacheLog([
    "##[debug]Cache not found for version some-version of keys: something, fallback",
    "Cache not found for input keys: something, fallback",
  ].join("\n"));
  assert.equal(ordinary.outcome, "reported_miss");
  assert.equal(ordinary.match, "unknown");
  assert.equal(ordinary.matchedKey, null);
  assert.deepEqual(ordinary.evidence.map(({ kind }) => kind), ["version_miss", "reported_miss"]);

  const required = analyzeCacheLog("::error::Failed to restore cache entry. Exiting as fail-on-cache-miss is set. Input key: npm-linux");
  assert.equal(required.outcome, "reported_miss");

  const failed = analyzeCacheLog([
    "Cache hit for restore-key: npm-old",
    "::warning file=restore.ts::Failed to restore: do-not-retain-sensitive-detail",
    "Cache not found for input keys: do-not-retain-sensitive-detail",
    "##[debug]ZIP download address: do-not-retain-sensitive-detail",
  ].join("\n"));
  assert.equal(failed.outcome, "restore_failed");
  assert.equal(failed.match, "fallback");
  assert.equal(failed.matchedKey, "npm-old");
  assert.deepEqual(failed.evidence.map(({ line, kind }) => [line, kind]),
    [[1, "fallback_selected"], [2, "restore_failed"], [3, "reported_miss"]]);
  assert.doesNotMatch(JSON.stringify(failed), /do-not-retain-sensitive-detail/);
});

test("avoids classifying echoes, cache saves, empty excerpts, redactions and uncertain key comparisons", () => {
  const unknown = analyzeCacheLog([
    "echo Cache restored from key: unrelated",
    "2026-11-29T08:31:52.1159273Z ##[debug]Unknown prefix Cache hit for: unrelated",
    "Cache saved with key: unrelated",
    "Cache Size: ~12 MB (12582912 B)",
  ].join("\n"));
  assert.equal(unknown.outcome, "unknown");
  assert.deepEqual(unknown.evidence, []);
  assert.equal(analyzeCacheLog("").outcome, "unknown");

  const masked = analyzeCacheLog("Cache restored from key: npm-***", { primaryKey: "npm-***" });
  assert.equal(masked.outcome, "restored");
  assert.equal(masked.match, "unknown");
  assert.equal(masked.primaryKey, null);
  assert.equal(masked.matchedKey, null);
  assert.equal(analyzeCacheLog("Cache restored from key: npm-LINUX", { primaryKey: "npm-linux" }).match, "unknown");
  assert.equal(analyzeCacheLog("Cache restored from key: npm-café", { primaryKey: "npm-cafe\u0301" }).match, "unknown");
});

test("marks contradictory outcomes, conflicting selected keys and multiple cache steps ambiguous", () => {
  const contradictory = [
    ["Cache restored from key: npm-a", "Cache found and can be restored from key: npm-a"],
    ["Cache restored from key: npm-a", "Cache not found for input keys: npm-a"],
    ["Cache hit for restore-key: npm-a", "Cache restored from key: npm-b"],
    ["##[group]Run actions/cache/restore@v6", "Cache restored from key: npm-a", "##[group]Run actions/cache/save@v6"],
  ];
  for (const lines of contradictory) {
    const receipt = analyzeCacheLog(lines.join("\n"));
    assert.equal(receipt.outcome, "ambiguous", lines.join(" | "));
    assert.equal(receipt.match, "unknown");
    assert.equal(receipt.matchedKey, null);
  }
  assert.equal(analyzeCacheLog("Cache hit for restore-key: npm-a", { primaryKey: "npm-a" }).outcome, "ambiguous");
});

test("bounds UTF-8 input and evidence without hiding later contradictory lines", () => {
  assert.equal(MAX_LOG_BYTES, 1048576);
  assert.equal(analyzeCacheLog("é".repeat(MAX_LOG_BYTES / 2)).outcome, "unknown");
  assert.throws(() => analyzeCacheLog("é".repeat(MAX_LOG_BYTES / 2 + 1)), /1 MiB/);
  assert.throws(() => analyzeCacheLog(" ".repeat(MAX_LOG_BYTES + 1)), /1 MiB/);
  assert.throws(() => analyzeCacheLog([]), /must be text/);
  for (const primaryKey of [8, null, "", " space ", "x,y", "\x00a", "a".repeat(513)]) {
    assert.throws(() => analyzeCacheLog("", { primaryKey }), /Primary key/);
  }

  const repeated = "Cache restored successfully\n".repeat(40);
  const receipt = analyzeCacheLog(repeated + "Cache not found for input keys: npm-a\n");
  assert.equal(receipt.outcome, "ambiguous");
  assert.equal(receipt.evidence.length, 32);
  assert.equal(receipt.evidence.at(-1).line, 32);
  assert.equal(receipt.evidenceTruncated, true);
});
