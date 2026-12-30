import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import expected from "./state.json" with { type: "json" };

const binary = resolve(process.argv[2] ?? "bazel-bin/tests/state/state_cases");
const lines = execFileSync(binary, [], {encoding:"utf8", timeout:10000}).trim().split(/\r?\n/);
for (const row of expected.projections) {
  assert.deepEqual(lines.splice(0, row.length).map(x => JSON.parse(x)), row);
}
for (const {method, consumed, timeouts, result} of expected.waits) {
  for (const ms of timeouts) assert.equal(lines.shift(), "timeout " + ms, method);
  assert.equal(lines.shift(), consumed + " " + result, method);
}
assert.equal(lines.length, 0);
console.log("81 state values and 10 virtual wait sequences passed");
