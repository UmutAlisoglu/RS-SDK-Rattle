# RS-SDK-Rattle

An experimental port of [RS-SDK](https://github.com/MaxBittker/rs-sdk) to [Rattle](https://github.com/anthropics/rattle). The first end-to-end example is the default `chopTree()` action. It runs offline or against a local gateway. **Both AnTT kernels checked 16 properties of the model. The checked Rattle implementation build is still pending.**

The test that motivated this port starts with three logs. The browser accepts the chop request, then the tree disappears. If the inventory still holds three logs, the operation fails. If the same update brings the count to four, it succeeds.

| Component | Current scope |
| --- | --- |
| [Decision library](sdk/src/lib.rt) | Match replies, classify chop outcomes, choose trade buttons and gate follow-up requests. |
| [AnTT model](sdk/specs/Lib.antt) | Specify the five pure functions and [check 16 properties](tests/ModelProofs.antt) for all inputs. |
| [State](state/src/lib.rt) | Query inventory, equipment, bank, skills, NPCs, locations and prayer flags. Poll five wait conditions with explicit timers. |
| [Wire](wire/src/lib.rt) | Construct all 41 action kinds, the SDK request envelope and two-step trade quantities. |
| [Chat](chat/src/lib.rt) | Merge overlapping histories, read recent and unread messages, split text and pace public or private messages. |
| [Replay driver](replay/src/main.rt) | Select a plain tree, sum matching stacks, emit one interaction and process a stream of observations. |
| [Local adapter](tools/local-chop.mjs) | Relay messages to a gateway on 127.0.0.1. No automatic retries. |
| [Porting checklist](PORTING.md) | Track 177 documented methods and 41 wire actions. No full SDK parity claim. |

## Try the offline behavior tests

With Node.js 24, Bun 1.5.0 and stable Rust with edition 2024 support on PATH, run from the project root.

```sh
node tests/smoke.mjs
```

Expect 3 unit tests, 17 chop replays, 6 ordering checks and 5 WebSocket cases. The suite also compares 81 state values, 10 wait sequences, 45 captured packets, 2 schema cases and 54 trade sequences. The offline checks require no credentials or emulator.

This is a **Rust compatibility test**. It compiles the shared function bodies with rustc in a temporary directory, omitting Rattle annotations that rustc cannot parse. It checks observable behavior only. Rattle syntax, the AnTT definitions and proof obligations require the separate build below.

## Reproduce the upstream behavior

Set up the original SDK in a sibling directory. The test uses Bun to run the real [chopTree method](https://github.com/MaxBittker/rs-sdk/blob/48ce6555703993128d87faa3288395e1a517be5d/sdk/actions.ts#L702-L738) against synthetic inventories and locations. It intercepts outbound actions and substitutes a deterministic observation stream and virtual timeout.

```sh
git clone --filter=blob:none --sparse https://github.com/MaxBittker/rs-sdk.git ../rs-sdk
git -C ../rs-sdk sparse-checkout set sdk server/vendor/rsmod-pathfinder server/gateway server/engine/src/util
git -C ../rs-sdk checkout --detach 48ce6555703993128d87faa3288395e1a517be5d
bun tests/reference.mjs
bun tests/state-reference.mjs
bun tests/chat-reference.mjs
bun tests/wire-reference.mjs
node tools/inventory.mjs
node tests/smoke.mjs --upstream
```

Set `RS_SDK` to use another clean checkout at the same revision. The reference scripts and inventory generator accept `--write` to refresh fixtures. The `--upstream` test starts the original Bun gateway on loopback and uses a simulated browser bot for seven cases. It requires no game server.

The reference implementation determines [quantity totals](https://github.com/MaxBittker/rs-sdk/blob/48ce6555703993128d87faa3288395e1a517be5d/sdk/index.ts#L881-L895), [location preference](https://github.com/MaxBittker/rs-sdk/blob/48ce6555703993128d87faa3288395e1a517be5d/sdk/action-quantity.ts#L73-L104), [interaction fields](https://github.com/MaxBittker/rs-sdk/blob/48ce6555703993128d87faa3288395e1a517be5d/sdk/index.ts#L1135-L1138) and [reply correlation](https://github.com/MaxBittker/rs-sdk/blob/48ce6555703993128d87faa3288395e1a517be5d/sdk/index.ts#L2103-L2114). The [Blood port](https://github.com/1GMedia/blood-rs-sdk/blob/83756c611a185a0ffa494d739d96212597d1a085/PORTING.md) informs the migration plan. Exact source revisions are in [upstreams.json](upstreams.json).

## Check the mathematical model

On Linux, use the same pinned source tree as the compiler. This shorter path works before the full compiler is built.

```sh
git clone --no-checkout https://github.com/anthropics/rattle.git ../rattle
git -C ../rattle checkout --detach 3237c1496bb7566637d2bacf51c67d8c984d4e56
(cd ../rattle/antt && rustup toolchain install && cargo build --locked -p antt -p antt-core --jobs 4)
bash tools/check-model.sh --recheck
```

The script loads the exact library specification and theorems in a temporary AnTT project with a fresh cache. It rechecks the resulting terms with both kernels and enables native natural numbers. The proof covers these definitions. Connecting the source code to them also requires the Rattle build.

## Build and check with Rattle

Use a fresh x86-64 Linux checkout with AVX2, GCC, Git, Bash 4.4+, GNU tools, rustup, Bazelisk as `bazel`, Node.js and Bun. Allow 32 GiB of RAM for bootstrapping. [Upstream](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/README.md#building-from-source) estimates four to six hours on 12 cores. Use only trusted sources, binaries and caches.

```sh
bash tools/bootstrap.sh
bash tools/check.sh
```

The first command prepares a sibling `../rattle` checkout at the pinned revision and builds its compiler if missing. The second runs the upstream cat and stack examples, builds the checked targets, runs the library tests and exercises the Bazel-built executable against the recorded traces and loopback gateway. For an individual open goal, iterate with `bazel run //sdk:chop.dev` and rerun the checked build for a verdict.

Hosted CI runs the reference tests, compatibility tests, Bazel analysis and standalone AnTT checks. An optional manual workflow on main requires a dedicated trusted Linux runner labeled `rattle` with `RATTLE_CHECKOUT` pointing to the pinned, prebuilt source tree. Use `bash tools/check.sh --upstream` to also test the Bazel-built executable with the pinned gateway.

## Run one action on a local emulator

After the checked build, start the original local emulator and a disposable bot with its UI unblocked. Substitute your local bot name and gateway port. **Control mode takes over from any existing controller of this bot.** Use `RS_LOCAL_PASSWORD` if the local gateway requires authentication.

```sh
node tools/local-chop.mjs --control mybot 7780
```

The process issues one interaction, waits for an observation or deadline and disconnects. The browser bot in the automated relay tests is simulated. A complete emulator run remains pending.

## Proof boundary and remaining work

The model requires acceptance and a strict increase in observed log count for success. A valid gain before timeout succeeds even if the tree disappeared. A reply requires a pending request and matching identifiers. An unsuccessful [trade click](https://github.com/MaxBittker/rs-sdk/blob/48ce6555703993128d87faa3288395e1a517be5d/sdk/index.ts#L1462-L1480) cannot trigger a quantity submission.

The model assumes accurate snapshots, an ordered deadline event, fresh request IDs and a caller that clears pending requests. Inventory growth alone cannot establish who felled a tree. The adapter, input validation, target selection, name matching, inventory totals, driver state transitions and real-time scheduling have no functional proof here.

The [chat budget](https://github.com/MaxBittker/rs-sdk/blob/48ce6555703993128d87faa3288395e1a517be5d/sdk/chunking.ts#L14-L51) predicate checks the character and packed length bounds given computed costs. The cost calculation and splitting algorithm are tested separately. The port rejects zero caps and an unsplittable Unicode scalar instead of emitting half of a surrogate pair. Names and common-letter costs use ASCII case folding.

The local adapter uses bounded LF-delimited fields and decimal request IDs. It supports the default tree target only. The state API is a typed subset with literal ASCII matching and compact inventory arrays. The [wire layer](wire/src/lib.rt) builds payloads with explicit arguments. Encoding an action does not implement all upstream preconditions, defaults or game effects. Remaining work includes general selectors, blocking UI, multi-request sessions, reconnects and the other high-level actions.
