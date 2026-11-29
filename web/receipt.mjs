export const MAX_LOG_BYTES = 1048576;

const MAX_EVIDENCE = 32;
const MAX_KEY_LENGTH = 512;
const timestampPrefix = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z[ \t]+/;
const logLabel = /^(?:##\[(?:debug|notice|warning|error|group)\]|\[warning\]|::(?:debug|notice|warning|error|group)(?: [^:\r\n]*)?::)/;
const cacheStep = /^Run actions\/cache(?:\/(?:restore|save))?@[^\s]+[ \t]*$/;
const hiddenKey = /\*{3,}/;
const invalidKey = /[,\p{Cc}\p{Bidi_Control}\p{Zl}\p{Zp}]/u;
const ascii = /^[\u0020-\u007e]+$/;

const keyMarkers = [
  ["fallback_selected", "Cache hit for restore-key: "],
  ["restored", "Cache restored from key: "],
  ["lookup_only", "Cache found and can be restored from key: "],
];

function validKey(value) {
  return typeof value === "string" && value.length > 0 && value.length <= MAX_KEY_LENGTH
    && value === value.trim() && !invalidKey.test(value);
}

function readMarker(raw) {
  const body = raw.trimStart().replace(timestampPrefix, "").trimStart()
    .replace(logLabel, "").trimStart();
  if (cacheStep.test(body)) return { kind: "step_start", text: "Run actions/cache" };

  for (const [kind, prefix] of keyMarkers) {
    if (!body.startsWith(prefix)) continue;
    const value = body.slice(prefix.length);
    if (!validKey(value)) return null;
    return { kind, text: prefix.slice(0, -2), key: hiddenKey.test(value) ? null : value };
  }

  // Some historical bundles logged the requested key here even on a fallback.
  if (body.startsWith("Cache hit for: ") && validKey(body.slice("Cache hit for: ".length))) {
    return { kind: "selection_observed", text: "Cache hit reported" };
  }
  if (body.trimEnd() === "Cache restored successfully") {
    return { kind: "restore_completed", text: "Cache restored successfully" };
  }
  if (body.trimEnd() === "Lookup only - skipping download") {
    return { kind: "lookup_only_notice", text: "Lookup only - skipping download" };
  }
  if (body.startsWith("Failed to restore: ")) {
    return { kind: "restore_failed", text: "Failed to restore" };
  }
  if (body.startsWith("Cache not found for input keys: ")) {
    return { kind: "reported_miss", text: "Cache not found for input keys" };
  }
  if (body.startsWith("Failed to restore cache entry. Exiting as fail-on-cache-miss is set. Input key: ")) {
    return { kind: "reported_miss", text: "Failed to restore cache entry (fail-on-cache-miss)" };
  }
  if (/^Cache not found for version \S+ of keys: .+/.test(body)) {
    return { kind: "version_miss", text: "Cache not found for logged version and keys" };
  }
  return null;
}

function compareKeys(primary, matched) {
  if (primary === null || matched === null) return "unknown";
  if (primary === matched) return "exact";

  // Avoid guessing about case-only matches or the source runner's Unicode comparison.
  if (ascii.test(primary) && ascii.test(matched) && primary.toLowerCase() !== matched.toLowerCase()) {
    return "fallback";
  }
  return "unknown";
}

function classify(kinds, primary, matched, conflicting) {
  const fallback = kinds.has("fallback_selected");
  const selected = fallback || kinds.has("selection_observed");
  const restored = kinds.has("restored") || kinds.has("restore_completed");
  const lookup = kinds.has("lookup_only") || kinds.has("lookup_only_notice");
  const failed = kinds.has("restore_failed");
  const debugMiss = kinds.has("version_miss");
  const miss = kinds.has("reported_miss") || debugMiss;

  const comparedMatch = compareKeys(primary, matched);
  if (conflicting || (restored && lookup)
    || ((restored || lookup) && (failed || miss)) || (debugMiss && (selected || failed))
    || (selected && miss && !failed) || (fallback && comparedMatch === "exact")) {
    return { outcome: "ambiguous", match: "unknown", matchedKey: null };
  }

  let outcome = "unknown";
  if (restored) outcome = "restored";
  else if (lookup) outcome = "lookup_only";
  else if (failed) outcome = "restore_failed";
  else if (miss) outcome = "reported_miss";
  else if (selected) outcome = "selection_observed";

  return {
    outcome,
    match: fallback ? "fallback" : comparedMatch,
    matchedKey: matched,
  };
}

export function analyzeCacheLog(log, { primaryKey } = {}) {
  if (typeof log !== "string") throw new TypeError("Cache log must be text.");
  if (log.length > MAX_LOG_BYTES || new TextEncoder().encode(log).length > MAX_LOG_BYTES) {
    throw new RangeError("Cache log exceeds the 1 MiB limit.");
  }
  if (primaryKey !== undefined && !validKey(primaryKey)) {
    throw new TypeError("Primary key must be 1–512 characters without commas, controls, or surrounding whitespace.");
  }
  const primary = primaryKey !== undefined && !hiddenKey.test(primaryKey) ? primaryKey : null;
  const kinds = new Set();
  const evidence = [];
  let stepStarts = 0;
  let matchedKey = null;
  let conflictingKeys = false;
  let evidenceTruncated = false;
  const lines = log.split(/\r\n|\n|\r/);
  for (const [index, raw] of lines.entries()) {
    const marker = readMarker(raw);
    if (!marker) continue;
    kinds.add(marker.kind);
    if (marker.kind === "step_start") stepStarts++;
    if (marker.key) {
      if (matchedKey !== null && matchedKey !== marker.key) conflictingKeys = true;
      matchedKey = marker.key;
    }
    if (evidence.length < MAX_EVIDENCE) {
      evidence.push({ line: index + 1, kind: marker.kind, text: marker.text });
    } else {
      evidenceTruncated = true;
    }
  }

  const result = classify(kinds, primary, matchedKey, conflictingKeys || stepStarts > 1);
  return {
    schemaVersion: 1,
    outcome: result.outcome,
    match: result.match,
    primaryKey: primary,
    matchedKey: result.matchedKey,
    evidence,
    evidenceTruncated,
  };
}
