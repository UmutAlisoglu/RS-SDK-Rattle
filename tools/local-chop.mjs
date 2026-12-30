// Opt-in single-request adapter. Restrict the socket to an explicit loopback port.
// Control mode pre-empts other controllers of this local bot. Never retry a click.
import {spawn} from "node:child_process";
import {createInterface} from "node:readline";
import {randomInt} from "node:crypto";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {frame, snapshot} from "./frames.mjs";

export async function localChop({binary, port, username, password = "", signal}) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid local port");
  if (!username || /[\r\n]/.test(username)) throw new Error("Expected a local bot name");
  signal?.throwIfAborted();
  const socket = new WebSocket("ws://127.0.0.1:" + port);
  const session = randomInt(1, 0x100000000);
  const id = randomInt(1, 0x100000000);
  const child = spawn(binary, [], {stdio:["pipe","pipe","inherit"], env:{}});
  let timer, abort;
  try {
    return await new Promise((resolveResult, reject) => {
      let authenticated = false;
      let started = false;
      let finished = false;
      const send = fields => {
        if (!child.stdin.write(frame(fields)) && child.stdin.writableLength > 2097152) {
          reject(new Error("Local stream backlog exceeded"));
        }
      };
      const arm = (ms, fn) => {
        clearTimeout(timer);
        timer = setTimeout(fn, ms);
      };
      const expire = event => {
        send([event]);
        arm(5000, () => reject(new Error("Local driver did not exit")));
      };
      abort = () => reject(new Error("Cancelled"));
      signal?.addEventListener("abort", abort, {once:true});
      arm(30000, () => reject(new Error("Gateway handshake timed out")));
      child.on("error", reject);
      child.stdin.on("error", reject);
      child.on("close", code => {
        if (!finished) reject(new Error("Driver exited before an outcome (" + code + ")"));
      });
      const lines = createInterface({input:child.stdout});
      lines.on("line", line => {
        try {
          if (line.startsWith("{")) {
            const request = JSON.parse(line);
            socket.send(line);
            arm(request.actionTimeoutMs, () => expire("dispatch_deadline"));
          } else if (line.startsWith("wait ")) {
            arm(Number(line.slice(5)), () => expire("deadline"));
          } else if (line.startsWith("success ") || line.startsWith("failure ")) {
            finished = true;
            resolveResult(line);
          } else if (line !== "ignored" && line !== "wait") {
            reject(new Error("Unknown driver output"));
          }
        } catch (error) { reject(error); }
      });
      socket.onopen = () => socket.send(JSON.stringify({
        type:"sdk_connect", mode:"control", username, password, clientId:"rattle-" + session
      }));
      socket.onclose = () => reject(new Error("Disconnected, outcome unknown"));
      socket.onerror = () => reject(new Error("Could not reach the local gateway"));
      socket.onmessage = ({data}) => {
        try {
          if (typeof data !== "string" || data.length > 4194304) throw new Error("Bad gateway frame");
          const m = JSON.parse(data);
          if (m.type === "sdk_error") {
            if (m.actionId && m.actionId !== String(id)) return;
            throw new Error("Gateway refused the session or request");
          }
          if (m.type === "sdk_connected") {
            if (m.success === false || m.mode === "observe") throw new Error("Control unavailable");
            if (!authenticated) arm(15000, () => reject(new Error("No ready local snapshot")));
            authenticated = true;
          } else if (authenticated && m.type === "sdk_state") {
            const s = m.state;
            if (!started) {
              if (!s?.inGame || !s.player?.worldX || !s.player?.worldZ) return;
              if (m.stateReceivedAt && Date.now() - m.stateReceivedAt > 3000) return;
              if (s.dialog?.isOpen || s.interface?.isOpen) throw new Error("Close the blocking UI first");
              started = true;
              send([session, id, username, ...snapshot(s)]);
            } else {
              send(["state", ...snapshot(s)]);
            }
          } else if (started && m.type === "sdk_action_result" && typeof m.actionId === "string") {
            if (typeof m.result?.success !== "boolean") throw new Error("Missing action result");
            send(["reply", session, m.actionId, Number(m.result.success), m.result.message ?? ""]);
          }
        } catch (error) { reject(error); }
      };
    });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
    socket.close();
    if (child.exitCode === null) child.kill();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [flag, username, port] = process.argv.slice(2);
  if (flag !== "--control") throw new Error("Usage: node tools/local-chop.mjs --control BOT PORT");
  const result = await localChop({binary:resolve("bazel-bin/replay/replay"), username,
    port:Number(port), password:process.env.RS_LOCAL_PASSWORD});
  console.log(result);
  if (result.startsWith("failure ")) process.exitCode = 1;
}
