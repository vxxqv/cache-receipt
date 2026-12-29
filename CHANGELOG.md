# Changelog

## 0.2.0

- Pin a baseline in the browser and compare a second restore step.
- Compare two excerpts with `--baseline` and separate primary keys. Optionally exit 1 for a lost restore with `--fail-on-loss`.
- Copy key-free comparison JSON. Single receipts retain their original fields and exit codes.
- Classify lookup-only or incomplete comparisons as inconclusive.

See the [comparison guide](docs/comparison.md).
