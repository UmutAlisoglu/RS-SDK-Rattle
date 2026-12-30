import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import traces from "./traces.json" with { type: "json" };
import { snapshot, frame } from "../tools/frames.mjs";

const binary = resolve(process.argv[2] ?? "bazel-bin/replay/replay");
function run(args) {
  return execFileSync(binary, [], {input: frame(args), encoding: "utf8", timeout: 5000})
    .trimEnd().split(/\r?\n/);
}
const reply = (session, id, result) => ["reply", session, id, Number(result.success), result.message];
const begin = initial => [7, 42, "offline", ...snapshot(initial)];
const request = action => ({type:"sdk_action", username:"offline", actionId:"42", actionTimeoutMs:60000, action});
const update = state => ["state", ...snapshot(state)];

for (const trace of traces) {
  const {name, initial, action, updates, observed, deadline, outcome} = trace;
  const args = begin(initial);
  if (trace.reply) args.push(...reply(7, 42, trace.reply));
  for (const state of updates) args.push(...update(state));
  args.push("deadline");
  const lines = run(args);
  if (action) {
    assert.deepEqual(JSON.parse(lines.shift()), request(action), name);
  }
  if (trace.reply?.success) {
    assert.equal(lines.shift(), "wait 30000", name + " dispatch");
    for (const done of observed) {
      if (!done) assert.equal(lines.shift(), "wait", name + " observation");
    }
  }
  assert.equal(lines.length, 1, name);
  const [line] = lines;
  if (outcome.success) {
    const [, slot, message] = /^success (\d+) (.+)$/.exec(line);
    const logs = updates[observed.length - 1].inventory.find(i => i.slot === Number(slot));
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
const [action] = run([...start, "dispatch_deadline"]);
assert.deepEqual(JSON.parse(action), request(gain.action));
const success = "success 0 Chopped Tree";
assert.deepEqual(run([...start, ...reply(7, 99, rejected), ...reply(6, 42, rejected),
  ...accepted, ...reply(7, 42, rejected), ...change]),
  [action, "ignored", "ignored", "wait 30000", "ignored", success]);
assert.deepEqual(run([...start, ...change, ...accepted]), [action, success]);
assert.deepEqual(run([...start, ...change, ...reply(7, 42, rejected)]), [action, "failure stale"]);
assert.deepEqual(run([...start, ...accepted, "deadline", ...change]),
  [action, "wait 30000", "failure Timed out waiting for logs from tree chop"]);
assert.deepEqual(run([...start, ...reply(7, "act-ignored", rejected), ...reply(7,"042",rejected),
  ...accepted, "dispatch_deadline", ...change]), [action, "ignored", "ignored", "wait 30000", success]);
assert.deepEqual(run([...start, "dispatch_deadline", ...accepted, ...change]),
  [action, "failure Action timed out: interactLoc"]);
console.log("6 additional reply and deadline ordering checks passed");
