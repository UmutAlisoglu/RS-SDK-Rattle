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
const replay = source("replay/src/main.rt").replace(/^#!\[dialect\(Rust\)\]\n/m, "");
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
  run("rustc", [...flags, "--extern", "chop=" + lib, "-o", exe("replay")], replay);
  run(process.execPath, ["tests/replay.mjs", exe("replay")]);
  run(process.env.BUN_BIN ?? "bun", ["tests/gateway.mjs", exe("replay")]);
} finally {
  rmSync(tmp, {recursive: true, force: true});
}
