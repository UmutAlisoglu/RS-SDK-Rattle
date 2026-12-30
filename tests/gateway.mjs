// Bun loopback fixture. The child selects the target, builds the action,
// correlates the response and decides the effect. No external gateway.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { resolve } from "node:path";
import { frame, snapshot } from "./frames.mjs";
import traces from "./traces.json" with { type: "json" };

const binary = resolve(process.argv[2] ?? "bazel-bin/replay/replay");
async function exercise(trace) {
  let socket;
  let child;
  let timer;
  let rejectRun;
  const username = "offline";
  const requests = [];
  const output = [];
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(req, server) {
      if (!server.upgrade(req)) return new Response("WebSocket only", {status: 400});
    },
    websocket: {
      message(ws, text) {
        try {
          const msg = JSON.parse(text);
          requests.push(msg);
          const send = obj => ws.send(JSON.stringify(obj));
          if (msg.type === "sdk_connect") {
            send({type: "sdk_connected", success: true, mode: "control"});
            send({type: "sdk_state", state: trace.initial});
          } else {
            assert.equal(msg.type, "sdk_action");
            assert.deepEqual(msg.action, trace.action);
            // The unrelated response is a rejection. Consuming it would fail a valid chop.
            send({type: "sdk_action_result", actionId: "99", result: {success: false, message: "other"}});
            send({type: "sdk_action_result", actionId: msg.actionId, result: trace.reply});
            for (const state of trace.updates) send({type: "sdk_state", state});
          }
        } catch (error) { rejectRun(error); }
      }
    }
  });
  try {
    await new Promise((done, reject) => {
      rejectRun = reject;
      timer = setTimeout(() => reject(new Error("loopback timed out: " + trace.name)), 5000);
      child = spawn(binary, [], {stdio: ["pipe", "pipe", "inherit"]});
      child.on("error", reject);
      child.stdin.on("error", reject);
      const send = fields => child.stdin.write(frame(fields));
      const session = 7, id = 42;
      let first = true;
      socket = new WebSocket("ws://127.0.0.1:" + server.port);
      socket.onerror = () => reject(new Error("local socket error"));
      socket.onopen = () => socket.send(JSON.stringify({type: "sdk_connect", username, mode: "control"}));
      socket.onmessage = ({data}) => {
        try {
          const msg = JSON.parse(data);
          if (msg.type === "sdk_connected") {
            assert(msg.success);
          } else if (msg.type === "sdk_state") {
            send([...(first ? [session, id] : ["state"]), ...snapshot(msg.state)]);
            first = false;
          } else if (msg.type === "sdk_action_result") {
            send(["reply", session, Number(msg.actionId), Number(msg.result.success), msg.result.message]);
          } else throw new Error("unexpected message");
        } catch (error) { reject(error); }
      };
      const lines = createInterface({input: child.stdout});
      lines.on("line", line => {
        output.push(line);
        if (!line.startsWith("interactLoc ")) return;
        const [type, x, z, locId, optionIndex, reason] = line.split(" ");
        socket.send(JSON.stringify({type: "sdk_action", username, actionId: String(id),
          action: {type, x: +x, z: +z, locId: +locId, optionIndex: +optionIndex, reason}}));
      });
      child.on("close", code => code === 0 ? done() : reject(new Error("driver exit " + code)));
    });
    assert.deepEqual(requests.map(m => m.type), ["sdk_connect", "sdk_action"]);
    assert.equal(output[1], "ignored");
    const result = trace.outcome;
    assert.equal(output.at(-1), (result.success ? "success 0 " : "failure ") + result.message, trace.name);
    if (trace.reply.success) assert.equal(output[2], "wait 30000");
  } finally {
    clearTimeout(timer);
    socket?.close();
    if (child && child.exitCode === null) child.kill();
    server.stop(true);
  }
}

for (const name of ["gain", "lost-tree", "refused", "simultaneous", "prefer-reachable"]) {
  await exercise(traces.find(t => t.name === name));
}
console.log("5 loopback WebSocket scenarios passed");
