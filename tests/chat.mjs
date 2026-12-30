import {execFileSync} from "node:child_process";
import assert from "node:assert/strict";
import {resolve} from "node:path";
import expected from "./chat.json" with {type:"json"};
const binary = resolve(process.argv[2] ?? "bazel-bin/tests/chat/chat_cases");
const args = expected.chunks.flatMap(c => [String(c.limit), c.text]);
const output = execFileSync(binary, args, {encoding:"utf8",timeout:10000}).trimEnd().split(/\r?\n/);
for (const c of expected.chunks) {
  const size = Number(output.shift());
  assert.deepEqual(output.splice(0, size), c.expected);
}
for (const observation of expected.history) {
  for (const lines of observation) {
    assert.deepEqual(output.splice(0, lines.length), lines);
    assert.equal(output.shift(), "-");
  }
}
assert.deepEqual(output.map(line=>JSON.parse(line)), expected.actions);
console.log("12 chat splits, 6 history snapshots, retention and send pacing passed");
