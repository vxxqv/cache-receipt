# Cache Receipt

[![Verify](https://github.com/vxxqv/cache-receipt/actions/workflows/verify.yml/badge.svg)](https://github.com/vxxqv/cache-receipt/actions/workflows/verify.yml)

Read one GitHub Actions cache step and see what happened to the cache. Cache Receipt shows whether the action restored an archive, only looked it up, reported a miss, or failed during restore. Each finding points to lines in the excerpt you supplied.

[Try the browser demo](https://vxxqv.github.io/cache-receipt/).

[![Cache Receipt showing a fallback restore and the log lines behind it](docs/demo.png)](https://vxxqv.github.io/cache-receipt/)

## Try the example

Use Node.js 24 from a clone of this repository. There are no dependencies to install.

```sh
git clone https://github.com/vxxqv/cache-receipt.git
cd cache-receipt
node bin/cache-receipt.mjs --primary cache-receipt-linux-new examples/fallback.log
```

The synthetic example reports `restored` with a `fallback` match. The log records selection of `cache-receipt-linux-old`, completion of the restore, and the key that was restored. The values and timestamps in [the example](examples/fallback.log) are synthetic. The message formats come from [actions/cache](https://github.com/actions/cache/blob/v6/src/restoreImpl.ts) and [the Actions toolkit](https://github.com/actions/toolkit/blob/main/packages/cache/src/cache.ts).

## Read your own log

1. Open the workflow run, select its job, and expand the `actions/cache` or `actions/cache/restore` step. Copy the excerpt for that single step. Cache Receipt recognizes log messages from v4 through v6. Keep the `Run actions/cache…` line if present. [GitHub’s workflow log guide](https://docs.github.com/en/actions/how-tos/monitor-workflows/use-workflow-run-logs)
2. Save the excerpt as UTF-8 text. The CLI accepts up to 1 MiB (1,048,576 bytes) of plain or timestamped lines.
3. Run the classifier. Supply `--primary` if you know the full primary key as it resolved on that run.

```text
node bin/cache-receipt.mjs [--primary RESOLVED_KEY] [--format text|json] [LOG_FILE|-]
```

With no file or with `-`, the CLI reads standard input. For example, this format works with an existing excerpt file in a POSIX shell.

```sh
node bin/cache-receipt.mjs --format json < cache-step.log
```

## Compare two runs

In the browser, choose **Fallback restore**, **Pin as baseline**, then **Reported miss**. Copy the comparison JSON to share the transition without either key. Clear the baseline to return to the full receipt.

```sh
node bin/cache-receipt.mjs --baseline examples/fallback.log --format=json examples/miss.log
```

This returns `restore_lost`. Add `--fail-on-loss` to exit 1 for that transition. Each excerpt has its own 1 MiB limit. See the [comparison guide](docs/comparison.md) for key matching and inconclusive results.

## Interpret the receipt

| Outcome | What the excerpt shows |
| --- | --- |
| `restored` | A completion message or a key the action says it restored. |
| `lookup_only` | The action reported a lookup without a download. |
| `reported_miss` | The action logged a miss for the attempted lookup. |
| `restore_failed` | The action logged a restore failure. |
| `selection_observed` | A cache selection appeared, with no restore or lookup result in the excerpt. |
| `unknown` | The excerpt contained too little recognized evidence to classify. |
| `ambiguous` | The excerpt contained conflicting evidence or more than one cache step. |

The match is reported separately as `exact`, `fallback`, or `unknown`. A fallback-specific selection message is direct evidence of a fallback. To compare a key from a restore or lookup result, supply the resolved primary key from that run, including any hash or expression value. Some older v4 releases print the requested key in a generic selection message, so that line alone only establishes that a cache was selected. [Dependency caching reference](https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching#cache-key-matching)

Line numbers start at 1 within the supplied excerpt. A receipt describes what a step reported. Use the action’s own `cache-hit` output for workflow conditions, and the run context and cache settings to investigate a miss. In single-log mode the CLI exits `0` for any valid receipt, including `unknown` and `ambiguous`, and `2` for invalid arguments or input.

The CLI runs offline. The browser demo processes pasted text and selected files on your device. Review the key text included in a receipt before sharing it. For local development, run `node --test`.
