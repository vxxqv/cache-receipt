import { compareReceipts, snapshot, changeLabels } from "./compare.mjs";
import { analyzeCacheLog, MAX_LOG_BYTES } from "./receipt.mjs";

const sampleBanner = "##[group]Run actions/cache/restore@v6";
const sampleKey = "npm-linux-abc2";
const samples = {
  fallback: {
    label: "Fallback restore",
    lines: [
      "Cache hit for restore-key: npm-linux-abc1",
      "Cache restored successfully",
      "Cache restored from key: npm-linux-abc1",
    ],
  },
  lookup: {
    label: "Lookup only",
    lines: [
      "Cache hit for: npm-linux-abc2",
      "Cache found and can be restored from key: npm-linux-abc2",
    ],
  },
  miss: {
    label: "Reported miss",
    lines: ["Cache not found for input keys: npm-linux-abc2, npm-linux-"],
  },
  failure: {
    label: "Restore failed",
    lines: ["##[warning]Failed to restore: archive extraction failed"],
  },
};

const outcomes = {
  restored: ["Cache restored", "The excerpt reports a completed restore.", "positive"],
  lookup_only: ["Lookup only", "The action found a cache in lookup-only mode.", "neutral"],
  reported_miss: ["Reported miss", "The excerpt reports a miss. The reason needs separate evidence.", "warning"],
  restore_failed: ["Restore failed", "The restore step reported an error.", "warning"],
  selection_observed: ["Cache selection observed", "A selection was reported. Restore completion still needs evidence.", "neutral"],
  unknown: ["Outcome unknown", "Try copying the relevant cache restore-step lines.", "neutral"],
  ambiguous: ["Conflicting evidence", "The excerpt has conflicting signals. Try one restore step.", "warning"],
};
const matchLabels = { exact: "Exact", fallback: "Fallback", unknown: "Unknown" };

const id = (name) => document.getElementById(name);
const text = (name, value) => { id(name).textContent = value; };
const log = id("log-excerpt");
const key = id("primary-key");
const fileInput = id("log-file");
const sampleButtons = [...document.querySelectorAll("[data-sample]")];
const fileLimit = new Intl.NumberFormat("en").format(MAX_LOG_BYTES / 1024) + " KiB";
const encoder = new TextEncoder();
let currentReceipt = null;
let baseline = null;
let awaitingSecond = false;
let comparison = null;

function refreshComparison() {
  resetCopy();
  comparison = baseline && !awaitingSecond ? compareReceipts(baseline, currentReceipt) : null;
  id("copy-receipt").disabled = awaitingSecond;
  text("copy-receipt", baseline ? "Copy comparison" : "Copy JSON");
  text("sharing", baseline ? "Comparison JSON omits keys and log excerpts."
    : "Review the included cache keys before sharing this receipt.");
  id("pin").hidden = Boolean(baseline);
  id("unpin").hidden = !baseline;
  const describe = (entry) => outcomes[entry.outcome][0] + " (" + matchLabels[entry.match] + ")";
  text("comparison-status", comparison
    ? describe(baseline) + " → " + describe(currentReceipt) + ". " + changeLabels[comparison.change] + "."
    : "Pin this result, then analyze a second log.");
}

id("pin").addEventListener("click", () => {
  baseline = snapshot(currentReceipt);
  awaitingSecond = true;
  refreshComparison();
  text("comparison-status", "Baseline pinned. Choose another example or analyze the next log to compare.");
  id("unpin").focus();
});
id("unpin").addEventListener("click", () => {
  baseline = null;
  awaitingSecond = false;
  refreshComparison();
  id("pin").focus();
});
let currentSample = "";
let keyFromSample = false;
let sourceLabel = "Pasted or edited log";
let inputRevision = 0;

text("input-limit", "UTF-8 text · Up to " + fileLimit);

function setExample(name) {
  currentSample = name;
  for (const button of sampleButtons) {
    button.setAttribute("aria-pressed", String(button.dataset.sample === name));
  }
}

function showError(message = "") {
  text("entry-error", message);
  id("entry-error").hidden = !message;
}

function resetCopy() {
  text("copy-status", "");
  id("copy-fallback-label").hidden = true;
  id("copy-fallback").hidden = true;
  id("copy-fallback").value = "";
}

function invalidateReceipt(message) {
  currentReceipt = null;
  comparison = null;
  resetCopy();
  id("copy-receipt").disabled = true;
  id("receipt-source").hidden = true;
  id("receipt-content").hidden = true;
  id("pending-receipt").hidden = false;
  text("pending-receipt", message);
  text("receipt-announcement", "");
}

function evidenceItem({ line, text: message }) {
  const item = document.createElement("li");
  const number = document.createElement("span");
  const description = document.createElement("span");
  number.className = "line-number";
  number.textContent = "Line " + line;
  description.textContent = message;
  item.append(number, description);
  return item;
}

function showReceipt(receipt, focus, announce) {
  currentReceipt = receipt;
  awaitingSecond = false;
  refreshComparison();
  const [title, description, tone] = outcomes[receipt.outcome];
  id("verdict").dataset.tone = tone;
  text("outcome", title);
  text("outcome-detail", description);
  text("key-match", matchLabels[receipt.match]);
  text("shown-primary", receipt.primaryKey || "Unavailable");
  text("shown-matched", receipt.matchedKey || "Unavailable");
  text("receipt-source", currentSample ? "Synthetic example · " + samples[currentSample].label : sourceLabel);
  id("evidence-lines").replaceChildren(...receipt.evidence.map(evidenceItem));
  id("no-evidence").hidden = receipt.evidence.length > 0;
  id("evidence-limit").hidden = !receipt.evidenceTruncated;
  id("pending-receipt").hidden = true;
  id("receipt-source").hidden = false;
  id("receipt-content").hidden = false;
  id("copy-receipt").disabled = false;
  if (focus) id("outcome").focus();
  if (announce && !focus) text("receipt-announcement", title + ". " + description);
}

function analyze({ focus = true, announce = true } = {}) {
  showError();
  const excerpt = log.value;
  if (excerpt.length > MAX_LOG_BYTES || encoder.encode(excerpt).length > MAX_LOG_BYTES) {
    invalidateReceipt("Use a shorter excerpt to analyze the log.");
    showError("The log exceeds " + fileLimit + ". Copy only the restore step.");
    if (focus) log.focus();
    return;
  }
  if (!excerpt.trim()) {
    invalidateReceipt("Analyze a restore-step log to see the receipt.");
    showError("Paste the log from one restore step or choose an example.");
    if (focus) log.focus();
    return;
  }
  let receipt;
  try {
    receipt = analyzeCacheLog(excerpt, { primaryKey: key.value || undefined });
  } catch (error) {
    invalidateReceipt("Check the inputs, then analyze the log again.");
    showError(error instanceof Error ? error.message : "Could not read this log.");
    if (focus) key.focus();
    return;
  }
  showReceipt(receipt, focus, announce);
}

function loadSample(name, announce = true) {
  inputRevision += 1;
  setExample(name);
  log.value = [sampleBanner, ...samples[name].lines].join("\n");
  key.value = sampleKey;
  keyFromSample = true;
  analyze({ focus: false, announce });
}

function acceptOwnLog(label) {
  setExample("");
  if (keyFromSample) key.value = "";
  keyFromSample = false;
  sourceLabel = label;
  showError();
  invalidateReceipt("Analyze the updated log to refresh the receipt.");
}

async function loadFile(file) {
  const revision = ++inputRevision;
  showError();
  if (file.size > MAX_LOG_BYTES) {
    showError("The file exceeds " + fileLimit + ". Use a single restore-step excerpt.");
    return;
  }
  let contents;
  try {
    contents = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
  } catch {
    if (revision === inputRevision) showError("The file could not be read as UTF-8 text.");
    return;
  }
  if (revision !== inputRevision) return;
  log.value = contents;
  acceptOwnLog("Local file");
  analyze({ focus: false });
}

async function copyReceipt() {
  const receipt = comparison ?? currentReceipt;
  if (!receipt) return;
  const json = JSON.stringify(receipt, null, 2) + "\n";
  resetCopy();
  try {
    await navigator.clipboard.writeText(json);
    if (receipt === (comparison ?? currentReceipt)) text("copy-status", comparison ? "Comparison copied." : "Receipt copied.");
  } catch {
    if (receipt !== (comparison ?? currentReceipt)) return;
    const fallback = id("copy-fallback");
    text("copy-fallback-label", comparison ? "Comparison JSON" : "Receipt JSON");
    id("copy-fallback-label").hidden = false;
    fallback.hidden = false;
    fallback.value = json;
    fallback.focus();
    fallback.select();
    text("copy-status", "Copy the selected JSON to share this result.");
  }
}

for (const button of sampleButtons) {
  button.addEventListener("click", () => loadSample(button.dataset.sample));
}
id("log-form").addEventListener("submit", (event) => {
  event.preventDefault();
  analyze();
});
log.addEventListener("input", () => {
  inputRevision += 1;
  acceptOwnLog("Pasted or edited log");
});
key.addEventListener("input", () => {
  inputRevision += 1;
  keyFromSample = false;
  showError();
  invalidateReceipt("Analyze again to apply the updated primary key.");
});
id("open-file").addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", () => {
  const file = fileInput.files[0];
  fileInput.value = "";
  if (file) loadFile(file);
});
id("copy-receipt").addEventListener("click", copyReceipt);
loadSample("fallback", false);
