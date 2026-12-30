# RS-SDK-Rattle

An experimental port of [RS-SDK](https://github.com/MaxBittker/rs-sdk) to [Rattle](https://github.com/anthropics/rattle). The first slice replays the default `chopTree()` action offline. It has **no Rattle build or proof verdict yet**. The project does not connect to a live game.

The test that motivated this port starts with three logs. The browser accepts the chop request, then the tree disappears. If the inventory still holds three logs, the operation fails. If the same update brings the count to four, it succeeds.

| Component | Current scope |
| --- | --- |
| [Decision library](sdk/src/lib.rt) | Match a pending reply by session and ID. Decide whether to wait, succeed, report a lost tree, reject or time out. |
| [AnTT model](sdk/specs/Lib.antt) | Specify the decision for every input and request automated proofs of agreement, soundness and the positive case. |
| [Replay driver](replay/src/main.rt) | Use Rattle's Rust dialect to select a plain tree, sum matching item stacks, emit the interaction and process a stream of observations. |
| [Test adapter](tests/gateway.mjs) | Exchange synthetic gateway messages through a WebSocket bound to loopback. One request per invocation. |
| [Porting checklist](PORTING.md) | Track 177 documented methods and 41 wire actions. No full SDK parity claim. |

## Try the offline behavior tests

With Node.js 24, Bun 1.5.0 and stable Rust with edition 2024 support on PATH, run from the project root.

```sh
node tests/smoke.mjs
```

Expect 2 unit tests, 16 reference replays, 4 extra ordering checks and 5 WebSocket cases. No credentials, external service, package installation or emulator are needed once the tools are installed.

This is a **Rust compatibility test**. It compiles the shared function bodies with rustc in a temporary directory, omitting Rattle annotations that rustc cannot parse. It checks observable behavior only. Rattle syntax, the AnTT definitions and proof obligations require the separate build below.

## Reproduce the upstream behavior

Set up the original SDK in a sibling directory. The test uses Bun to run the real [chopTree method](https://github.com/MaxBittker/rs-sdk/blob/48ce6555703993128d87faa3288395e1a517be5d/sdk/actions.ts#L702-L738) against synthetic inventories and locations. It intercepts outbound actions and substitutes a deterministic observation stream and virtual timeout.

```sh
git clone --filter=blob:none --sparse https://github.com/MaxBittker/rs-sdk.git ../rs-sdk
git -C ../rs-sdk sparse-checkout set sdk server/vendor/rsmod-pathfinder
git -C ../rs-sdk checkout --detach 48ce6555703993128d87faa3288395e1a517be5d
bun tests/reference.mjs
node tools/inventory.mjs
```

Set `RS_SDK` to use another clean checkout at the same revision. Pass `--write` to either command only when deliberately refreshing the traces or checklist. Review the diff before committing it.

The reference implementation determines [quantity totals](https://github.com/MaxBittker/rs-sdk/blob/48ce6555703993128d87faa3288395e1a517be5d/sdk/index.ts#L881-L895), [location preference](https://github.com/MaxBittker/rs-sdk/blob/48ce6555703993128d87faa3288395e1a517be5d/sdk/action-quantity.ts#L73-L104), [interaction fields](https://github.com/MaxBittker/rs-sdk/blob/48ce6555703993128d87faa3288395e1a517be5d/sdk/index.ts#L1135-L1138) and [reply correlation](https://github.com/MaxBittker/rs-sdk/blob/48ce6555703993128d87faa3288395e1a517be5d/sdk/index.ts#L2103-L2114). The [Blood port](https://github.com/1GMedia/blood-rs-sdk/blob/83756c611a185a0ffa494d739d96212597d1a085/PORTING.md) informs the migration plan. Exact source revisions are in [upstreams.json](upstreams.json).

## Build and check with Rattle

Use a fresh x86-64 Linux checkout with AVX2, GCC, Git, Bash 4.4+, GNU tools, rustup, Bazelisk as `bazel`, Node.js and Bun. Allow 32 GiB of RAM for bootstrapping. [Upstream](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/README.md#building-from-source) estimates four to six hours on 12 cores. Use only trusted sources, binaries and caches.

```sh
bash tools/bootstrap.sh
bash tools/check.sh
```

The first command prepares a sibling `../rattle` checkout at the pinned revision and builds its compiler if missing. The second runs the upstream cat and stack examples, builds the checked targets, runs the library tests and exercises the Bazel-built executable against the recorded traces and loopback gateway. For an individual open goal, iterate with `bazel run //sdk:chop.dev` and rerun the checked build for a verdict.

Hosted CI runs only the reference tests, compatibility tests and Bazel target analysis. An optional manual workflow on main requires a dedicated trusted Linux runner labeled `rattle` with `RATTLE_CHECKOUT` pointing to the pinned, prebuilt source tree. No such runner was configured at the first checkpoint.

## Proof boundary and remaining work

The contracts require that a successful decision follows acceptance and a strict increase in the observed log count. A valid gain before timeout must succeed even if the tree disappeared. The correlation contract requires a pending request and both matching identifiers. These contracts remain unchecked.

The model assumes accurate snapshots, an ordered deadline event, fresh request IDs and a caller that clears pending requests. Inventory growth alone cannot establish who felled a tree. The adapter, input validation, target selection, name matching, inventory totals, driver state transitions and real-time scheduling have no functional proof here.

The mock uses bounded LF-delimited fields and numeric IDs. It exercises only the default target and an unblocked UI. Full gateway authentication, arbitrary string IDs, general selectors, UI handling, real clocks, reconnects and emulator tests are pending. The next checkpoint is a checked Linux build, followed by testing these boundaries against the local emulator.
