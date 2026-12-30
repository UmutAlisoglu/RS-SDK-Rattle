// Cross-platform semantics smoke test only. rustc has no concept of AnTT.
// Never publish this temporary executable or use it for the checked build.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const source = path => readFileSync(path, "utf8").replaceAll("\r\n", "\n");
const kernel = source("sdk/src/lib.rt")
  .replace(/^#\[total\]\n/gm, "")
  .replace(/^    ensures \w+ \{ [^{}]+ \}\n/gm, "");
const dialect = path => source(path).replace(/^#!\[dialect\(Rust\)\]\n/m, "");
const tmp = mkdtempSync(join(tmpdir(), "rs-sdk-smoke-"));
const exe = name => join(tmp, name + (process.platform === "win32" ? ".exe" : ""));
const run = (tool, args, input) => execFileSync(tool, args, {input, stdio: ["pipe", "inherit", "inherit"]});
try {
  console.log("rustc compatibility smoke only. No Rattle compilation or proofs.");
  const flags = ["--edition=2024", "-Dwarnings", "-"];
  run("rustc", [...flags, "--test", "-o", exe("tests")], kernel);
  run(exe("tests"), []);
  const lib = join(tmp, "libchop.rlib");
  run("rustc", [...flags, "--crate-name", "chop", "--crate-type=rlib", "-o", lib], kernel);
  const wire = join(tmp, "libwire.rlib");
  run("rustc", [...flags, "--extern", "chop=" + lib, "--crate-name", "wire", "--crate-type=rlib", "-o", wire], dialect("wire/src/lib.rt"));
  const state = join(tmp, "libstate.rlib");
  run("rustc", [...flags, "--crate-name", "state", "--crate-type=rlib", "-o", state], dialect("state/src/lib.rt"));
  const deps = ["-L", tmp, "--extern", "chop=" + lib, "--extern", "wire=" + wire, "--extern", "state=" + state];
  const chat = join(tmp, "libchat.rlib");
  run("rustc", [...flags, ...deps, "--crate-name", "chat", "--crate-type=rlib", "-o", chat], dialect("chat/src/lib.rt"));
  run("rustc", [...flags, ...deps, "--extern", "chat=" + chat, "-o", exe("chat_cases")], dialect("tests/chat/src/main.rt"));
  run(process.execPath, ["tests/chat.mjs", exe("chat_cases")]);
  run("rustc", [...flags, ...deps, "-o", exe("state_cases")], dialect("tests/state/src/main.rt"));
  run(process.execPath, ["tests/state.mjs", exe("state_cases")]);
  run("rustc", [...flags, ...deps, "-o", exe("wire_cases")], dialect("tests/wire/src/main.rt"));
  run(process.execPath, ["tests/wire.mjs", exe("wire_cases")]);
  run("rustc", [...flags, ...deps, "-o", exe("replay")], dialect("replay/src/main.rt"));
  run(process.execPath, ["tests/replay.mjs", exe("replay")]);
  run(process.env.BUN_BIN ?? "bun", ["tests/gateway.mjs", exe("replay")]);
  if (process.argv.includes("--upstream")) {
    run(process.execPath, ["tests/upstream-gateway.mjs", exe("replay")]);
  }
} finally {
  rmSync(tmp, {recursive: true, force: true});
}
