// Run with Bun. Only this test imports the original SDK.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import pins from "../upstreams.json" with { type: "json" };

const root = resolve(process.env.RS_SDK ?? "../rs-sdk");
const git = (...args) => execFileSync("git", ["-C", root, ...args], {encoding: "utf8"}).trim();
assert.equal(git("rev-parse", "HEAD"), pins["MaxBittker/rs-sdk"], "wrong SDK revision");
assert.equal(git("status", "--porcelain", "--", "sdk", "server/vendor/rsmod-pathfinder"), "");
const sdkFile = name => pathToFileURL(resolve(root, "sdk", name)).href;
const { BotSDK } = await import(sdkFile("index.ts"));
const { BotActions } = await import(sdkFile("actions.ts"));

const tree = {id: 1276, x: 3200, z: 3201, name: "Tree"};
const other = {...tree, x: 3202};
const logs = (count, name = "Logs", slot = 0) => ({id: 1511, name, count, slot});
const state = (count, nearbyLocs = [tree]) => ({
  inventory: Array.isArray(count) ? count : [logs(count)], nearbyLocs
});
const start = state(3);
const yes = {success: true, message: "Dispatched"};
const no = {success: false, message: "Too far away"};

// Synthetic inputs. Expected actions and outcomes come from the upstream methods.
const scenarios = [
  ["gain", start, yes, [state(4)]],
  ["lost-tree", start, yes, [state(3, [])]],
  ["simultaneous", start, yes, [state(4, [])]],
  ["no-target", state(3, [{...tree, name: "Oak tree"}]), null, []],
  ["refused", start, no, []],
  ["ack-only", start, yes, []],
  ["deadline", start, yes, [state(3), state(2)]],
  ["same-id-different-tile", start, yes, [state(3, [other])]],
  ["replacement", start, yes, [state(3, [{...tree, id: 99}])]],
  ["lost-before-gain", start, yes, [state(3, []), state(4)]],
  ["zero-to-one", state([]), yes, [state(1)]],
  ["sparse-slot", state([]), yes, [state([logs(1, "Oak logs", 27), logs(1, "Logs", 6)])]],
  ["prefer-reachable", state(3, [{...tree, reachable: false}, other]), yes, [state(4, [other])]],
  ["fallback-unreachable", state(3, [{...tree, reachable: false}]), no, []],
  ["case-stack-and-slots", state([logs(2), logs(1, "Oak LOGS", 1)]), yes, [
    state([logs(3), {id: 995, name: "Coins", count: 99, slot: 1}]),
    state([logs(4, "Willow logs")])
  ]],
  ["stack-decrease", start, yes, [state(2, [])]],
  ["large-stacks", state([logs(2147483647), logs(2147483647, "Logs", 1)]), yes,
    [state([logs(2147483647), logs(2147483647, "Logs", 1), logs(2, "Logs", 2)])]]
];

async function capture([name, initial, reply, updates]) {
  const sdk = new BotSDK({botUsername: "offline", autoLaunchBrowser: false, autoReconnect: false});
  sdk.state = {...initial, dialog: {isOpen: false}};
  let action = null;
  let deadline = null;
  const observed = [];
  sdk.sendAction = async request => {
    assert.equal(action, null);
    action = request;
    return reply;
  };
  // Preserve waitForCondition's immediate check. Replace only the subscription
  // and clock so no sockets, sleeping, or credentials are needed.
  sdk.waitForObservation = async (predicate, timeout) => {
    assert.equal(timeout, 30000);
    for (const snapshot of updates) {
      sdk.state = snapshot;
      const done = predicate(snapshot);
      observed.push(done);
      if (done) return snapshot;
    }
    deadline = timeout;
    throw new Error("virtual deadline");
  };
  const outcome = await new BotActions(sdk).chopTree();
  assert.equal(action === null, reply === null);
  return {name, initial, reply, updates, action, observed, deadline, outcome};
}

const traces = [];
for (const scenario of scenarios) traces.push(await capture(scenario));
const file = new URL("./traces.json", import.meta.url);
if (process.argv.includes("--write")) writeFileSync(file, JSON.stringify(traces, null, 2) + "\n");
assert.deepEqual(traces, JSON.parse(readFileSync(file, "utf8")));
console.log(traces.length + " traces match pinned BotActions.chopTree");
