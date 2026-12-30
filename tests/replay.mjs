import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import traces from "./traces.json" with { type: "json" };

const binary = resolve(process.argv[2] ?? "bazel-bin/replay/replay");
function snapshot({inventory, nearbyLocs}) {
  return [
    inventory.length, ...inventory.flatMap(i => [i.name, i.count]),
    nearbyLocs.length, ...nearbyLocs.flatMap(l => [l.id, l.x, l.z, l.name, Number(l.reachable !== false)])
  ];
}
function run(args) {
  return execFileSync(binary, args.map(String), {encoding: "utf8", timeout: 5000})
    .trimEnd().split(/\r?\n/);
}
const reply = (session, id, result) => ["reply", session, id, Number(result.success), result.message];
const begin = initial => [7, 42, ...snapshot(initial)];
const update = state => ["state", ...snapshot(state)];

for (const trace of traces) {
  const {name, initial, action, updates, observed, deadline, outcome} = trace;
  const args = begin(initial);
  if (trace.reply) args.push(...reply(7, 42, trace.reply));
  for (const state of updates) args.push(...update(state));
  args.push("deadline");
  const lines = run(args);
  if (action) {
    const [type, x, z, locId, optionIndex, reason] = lines.shift().split(" ");
    assert.deepEqual({type, x: +x, z: +z, locId: +locId, optionIndex: +optionIndex, reason}, action, name);
  }
  if (trace.reply?.success) {
    assert.equal(lines.shift(), "wait", name + " dispatch");
    for (const done of observed) {
      if (!done) assert.equal(lines.shift(), "wait", name + " observation");
    }
  }
  assert.equal(lines.length, 1, name);
  const [line] = lines;
  if (outcome.success) {
    const [, index, message] = /^success (\d+) (.+)$/.exec(line);
    const logs = updates[observed.length - 1].inventory[Number(index)];
    assert.deepEqual({success: true, logs, message}, outcome, name);
  } else {
    assert.equal(line, "failure " + outcome.message, name);
  }
  if (deadline !== null) assert.equal(deadline, 30000);
}
console.log(traces.length + " action and effect replays passed");

// Hand-authored ordering cases outside the single-request reference fixture.
const gain = traces.find(t => t.name === "gain");
const start = begin(gain.initial);
const accepted = reply(7, 42, gain.reply);
const rejected = {success: false, message: "stale"};
const change = update(gain.updates[0]);
const action = "interactLoc 3200 3201 1276 1 SDK";
const success = "success 0 Chopped Tree";
assert.deepEqual(run([...start, ...reply(7, 99, rejected), ...reply(6, 42, rejected),
  ...accepted, ...reply(7, 42, rejected), ...change]),
  [action, "ignored", "ignored", "wait", "ignored", success]);
assert.deepEqual(run([...start, ...change, ...accepted]), [action, success]);
assert.deepEqual(run([...start, ...change, ...reply(7, 42, rejected)]), [action, "failure stale"]);
assert.deepEqual(run([...start, ...accepted, "deadline", ...change]),
  [action, "wait", "failure Timed out waiting for logs from tree chop"]);
console.log("4 additional reply and deadline ordering checks passed");
