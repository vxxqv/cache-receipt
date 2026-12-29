#!/usr/bin/env node

import { compareReceipts, changeLabels } from "../web/compare.mjs";
import { createReadStream } from "node:fs";
import { parseArgs } from "node:util";
import { analyzeCacheLog, MAX_LOG_BYTES } from "../web/receipt.mjs";

const help = `Usage: cache-receipt [--primary KEY] [--format text|json] [LOG_FILE|-]

Analyze a single GitHub Actions cache restore step. If no file is supplied,
read UTF-8 from stdin. The optional primary key is the evaluated key from the
workflow run. The receipt reports observations from the supplied excerpt.

Compare two steps with --baseline FILE [--baseline-primary KEY].
Comparison reports omit keys. --fail-on-loss exits 1 if a previous restore
becomes a reported miss or a restore failure.

Exit status: 0 report generated, 1 requested loss gate triggered, 2 input error.
`;

const outcomeLabels = {
  restored: "Restored",
  lookup_only: "Found by lookup only",
  reported_miss: "Reported miss",
  restore_failed: "Restore failed",
  selection_observed: "Selection observed",
  unknown: "Insufficient evidence",
  ambiguous: "Conflicting evidence",
};

function safeForLog(value) {
  return value.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]/g,
    (character) => "\\u" + character.charCodeAt(0).toString(16).padStart(4, "0"))
    .replaceAll("##[", "##\\u005b").replaceAll("::", "\\u003a\\u003a");
}

async function readLog(file) {
  const stream = file === "-" ? process.stdin : createReadStream(file);
  const chunks = [];
  let bytes = 0;
  for await (const chunk of stream) {
    bytes += chunk.byteLength;
    if (bytes > MAX_LOG_BYTES) throw new Error("the excerpt exceeds 1 MiB");
    chunks.push(chunk);
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks));
}

function showKey(key) {
  return key === null ? "—" : safeForLog(JSON.stringify(key));
}

function render(receipt, format) {
  if (format === "json") return safeForLog(JSON.stringify(receipt, null, 2)) + "\n";
  const lines = [
    outcomeLabels[receipt.outcome],
    "Key match · " + receipt.match,
    "Primary · " + showKey(receipt.primaryKey),
    "Matched · " + showKey(receipt.matchedKey),
  ];
  for (const evidence of receipt.evidence) lines.push(`  Line ${evidence.line} · ${evidence.text}`);
  if (receipt.evidenceTruncated) lines.push("  Additional evidence omitted.");
  return lines.join("\n") + "\n";
}

try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      primary: { type: "string" },
      baseline: { type: "string" },
      "baseline-primary": { type: "string" },
      "fail-on-loss": { type: "boolean" },
      format: { type: "string", default: "text" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) {
    process.stdout.write(help);
  } else {
    if (positionals.length > 1) throw new Error("provide one step log file or use stdin");
    if (!["text", "json"].includes(values.format)) throw new Error("format must be text or json");
    if (values.baseline === undefined && (values["baseline-primary"] !== undefined || values["fail-on-loss"])) {
      throw new Error("--baseline-primary and --fail-on-loss require --baseline FILE");
    }
    let baseline;
    if (values.baseline !== undefined) {
      if (!values.baseline || values.baseline === "-") throw new Error("--baseline requires a file path");
      baseline = analyzeCacheLog(await readLog(values.baseline), { primaryKey: values["baseline-primary"] });
    }
    const log = await readLog(positionals[0] ?? "-");
    const receipt = analyzeCacheLog(log, { primaryKey: values.primary });
    if (baseline) {
      const report = compareReceipts(baseline, receipt);
      const describe = (entry) => outcomeLabels[entry.outcome] + " · " + entry.match;
      process.stdout.write(values.format === "json" ? JSON.stringify(report, null, 2) + "\n"
        : [changeLabels[report.change], "Baseline · " + describe(report.baseline),
          "Current · " + describe(report.current)].join("\n") + "\n");
      if (values["fail-on-loss"] && report.change === "restore_lost") process.exitCode = 1;
    } else {
      process.stdout.write(render(receipt, values.format));
    }
  }
} catch (error) {
  const message = JSON.stringify(error.message).slice(1, -1);
  console.error("cache-receipt: " + safeForLog(message));
  process.exitCode = 2;
}
