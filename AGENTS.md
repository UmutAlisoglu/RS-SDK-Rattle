# Working on RS-SDK-Rattle

Keep upstream checkouts outside this Git tree. Pin revisions in `upstreams.json`. Read the pinned Rattle repository's `AGENTS.md`, `skills/rattle/SKILL.md`, `skills/antt/SKILL.md` and `rattle/docs/GUIDE.md` before editing the kernel or proofs.

For each new action, capture deterministic examples from the pinned SDK first. Include dispatch refusal, an acknowledgment without an effect, success, a misleading observation and a deadline. Use only a local test endpoint. Never commit credentials or game data.

Keep decisions in Rattle. Restrict adapters to transport and serialization. Specify what a successful result implies and when the function must succeed. Run `bash tools/check.sh` on a trusted Linux toolchain. A Rust smoke test, a Bazel analysis or an incremental development build gives no proof verdict. Keep failed goals visible and preserve the original obligations.

Update `tools/inventory.mjs` and regenerate `PORTING.md` when coverage changes. Document any remaining trust assumptions, unsupported inputs and exact reproduction commands in the README.
