# Security policy

Use GitHub’s [private reporting form](https://github.com/vxxqv/cache-receipt/security/advisories/new) to report a security issue. Include the version, platform, invocation and a minimal synthetic excerpt if possible. Remove credentials, internal paths and repository-specific cache keys from the report. If the form is unavailable, open an issue requesting a private contact method and keep the details out of the public thread.

The CLI analyzes the supplied text locally. The browser demo analyzes excerpts on your device. Review the exact excerpt and the generated receipt before sharing either. Single receipts may contain cache key text and line numbers from the input. Comparison reports omit both. The browser keeps a pinned classification in memory until you clear it or reload the page. Avoid including sensitive values in CLI arguments, which may persist in shell history.
