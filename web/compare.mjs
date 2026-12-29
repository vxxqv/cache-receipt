// Save only classifications. A second receipt must never expose a previous
// excerpt's cache keys, including in copied comparison JSON.
export function snapshot({ outcome, match }) {
  return { outcome, match };
}

const missed = new Set(["reported_miss", "restore_failed"]);

export function compareReceipts(before, after) {
  const baseline = snapshot(before);
  const current = snapshot(after);
  let change = "inconclusive";
  if (baseline.outcome === "restored" && missed.has(current.outcome)) {
    change = "restore_lost";
  } else if (missed.has(baseline.outcome) && current.outcome === "restored") {
    change = "restore_gained";
  } else if (baseline.outcome === "restored" && current.outcome === "restored") {
    change = "both_restored";
  } else if (missed.has(baseline.outcome) && missed.has(current.outcome)) {
    change = "neither_restored";
  }
  return { schemaVersion: 1, change, baseline, current };
}

export const changeLabels = {
  restore_lost: "Previous restore became a miss or failure",
  restore_gained: "Restore succeeded after a miss or failure",
  both_restored: "Both runs restored a cache",
  neither_restored: "Both runs reported a miss or failure",
  inconclusive: "Insufficient evidence for a restore comparison",
};
