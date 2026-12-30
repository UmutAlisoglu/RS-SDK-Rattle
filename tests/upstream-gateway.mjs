// The unmodified, pinned Bun gateway relays traffic between two loopback peers.
// Only the bot's browser side is simulated. No live game or login service.
import {spawn, execFileSync} from "node:child_process";
import {once} from "node:events";
import {createServer} from "node:net";
import {createInterface} from "node:readline";
import {resolve} from "node:path";
import assert from "node:assert/strict";
import pins from "../upstreams.json" with {type:"json"};
import traces from "./traces.json" with {type:"json"};
import {localChop} from "../tools/local-chop.mjs";

const root = resolve(process.env.RS_SDK ?? "../rs-sdk");
const git = (...args) => execFileSync("git", ["-C", root, ...args], {encoding:"utf8"}).trim();
assert.equal(git("rev-parse","HEAD"), pins["MaxBittker/rs-sdk"]);
assert.equal(git("status","--porcelain","--","server/gateway","server/engine/src/util","sdk"), "");
const binary = resolve(process.argv[2] ?? "bazel-bin/replay/replay");
const probe = createServer();
probe.listen(0, "127.0.0.1");
await once(probe, "listening");
const port = probe.address().port;
await new Promise(done => probe.close(done));
const server = spawn(process.env.BUN_BIN ?? "bun", ["--no-env-file", resolve(root,"server/gateway/gateway.ts")], {
  env:{...process.env, AGENT_PORT:String(port), GATEWAY_HOSTNAME:"127.0.0.1", GATEWAY_PUBLIC_PORT:"0",
    LOGIN_SERVER:"false", ENGINE_MANAGEMENT_URL:"http://127.0.0.1:1"},
  stdio:["ignore","pipe","inherit"]
});

async function exercise(trace, username) {
  const bot = new WebSocket("ws://127.0.0.1:" + port);
  const signal = AbortSignal.timeout(8000);
  let dispatches = 0;
  try {
    const ready = new Promise((done, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), {once:true});
      bot.onerror = () => reject(new Error("Bot socket error"));
      bot.onopen = () => bot.send(JSON.stringify({type:"connected", clientId:"test-" + username, username}));
      const state = (s,revision) => bot.send(JSON.stringify({type:"state", state:{
        ...s, tick:1, revision, inGame:true, player:{worldX:3200, worldZ:3201}
      }}));
      bot.onmessage = ({data}) => {
        const m = JSON.parse(data);
        if (m.type === "status") {
          state(trace.initial, 1);
          done();
        } else if (m.type === "action") {
          dispatches++;
          assert.deepEqual(m.action, trace.action);
          assert.equal(m.actionTimeoutMs, 60000);
          bot.send(JSON.stringify({type:"actionResult", actionId:m.actionId, result:trace.reply}));
          trace.updates.forEach((s,i) => state(s, i+2));
        }
      };
    });
    await ready;
    const result = await localChop({binary, port, username, signal});
    const {success, logs, message} = trace.outcome;
    assert.equal(result, (success ? "success " + logs.slot + " " : "failure ") + message, trace.name);
    assert.equal(dispatches, trace.action ? 1 : 0);
  } finally {
    bot.close();
  }
}

try {
  await new Promise((ready, reject) => {
    const timer = setTimeout(() => reject(new Error("Gateway startup timed out")), 10000);
    const lines = createInterface({input:server.stdout});
    lines.on("line", line => {
      if (line.includes("Gateway running at")) { clearTimeout(timer); ready(); }
    });
    server.on("error", reject);
    server.on("exit", () => { clearTimeout(timer); reject(new Error("Gateway stopped")); });
  });
  const cases = ["gain","lost-tree","refused","no-target","simultaneous","sparse-slot","case-stack-and-slots"];
  for (const [i,name] of cases.entries()) {
    await exercise(traces.find(t => t.name === name), "fixture" + i);
  }
  console.log(cases.length + " pinned upstream gateway cases passed with a simulated bot");
} finally {
  if (server.exitCode === null) server.kill();
}
