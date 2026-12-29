# Compare two restore steps

Choose the same job, runner and cache step on two runs. A different operating system, cache version or branch scope can change the outcome. This comparison reports the transition without inferring its cause.

```sh
node bin/cache-receipt.mjs --baseline before.log --baseline-primary key-before --primary key-after --format json after.log
```

The current excerpt can come from stdin. The baseline must be a file. Both inputs use the single-step parser independently. A missing primary key never borrows the other run's value.

| JSON change | Before | Current |
| --- | --- | --- |
| `restore_lost` | restored | reported miss or restore failure |
| `restore_gained` | reported miss or restore failure | restored |
| `both_restored` | restored | restored |
| `neither_restored` | reported miss or restore failure | reported miss or restore failure |
| `inconclusive` | either side has incomplete, conflicting or lookup-only evidence | |

The optional `--fail-on-loss` gate returns 1 only for `restore_lost`. Invalid input returns 2. All other comparisons return 0, including inconclusive ones. For stricter CI inspect `change` explicitly.

## Share a comparison

```json
{
  "schemaVersion": 1,
  "change": "restore_lost",
  "baseline": { "outcome": "restored", "match": "fallback" },
  "current": { "outcome": "reported_miss", "match": "unknown" }
}
```

The browser stores just the pinned classification in memory until cleared or reloaded. With a baseline pinned, Copy comparison omits key strings and log evidence. Single receipts still contain keys. Keep the original excerpts private.
