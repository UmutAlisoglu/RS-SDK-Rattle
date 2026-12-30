import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import reference from "./wire.json" with { type: "json" };

const binary = resolve(process.argv[2] ?? "bazel-bin/tests/wire/wire_cases");
const lines = execFileSync(binary, [], {encoding:"utf8", timeout:10000}).trim().split(/\r?\n/).map(line => JSON.parse(line));
for (const packet of reference.packets) assert.deepEqual(lines.shift(), packet, packet.type);
assert.deepEqual(lines.shift(), {type:"none", reason:"SDK"});
assert.deepEqual(lines.shift(), {type:"interactGroundItem", x:10, z:20, itemId:42, optionIndex:3, reason:"SDK"});
assert.deepEqual(lines.shift(), {type:"sdk_action", username:"a", actionId:'id-"7', actionTimeoutMs:500,
  action:{type:"say", message:"hi", reason:"SDK"}});
for (const {method, amount, refuseAt, sent, success} of reference.trades) {
  const name = [method, amount, refuseAt].join("/");
  assert.deepEqual(lines.splice(0, sent.length), sent, name);
  assert.equal(lines.shift(), success, name);
}
assert.equal(lines.length, 0);
console.log("45 captured packets, 2 schema cases, observer envelope and 54 trade sequences passed");
