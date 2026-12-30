#!/usr/bin/env bash
# Check properties of the same model imported by the Rattle contracts.
set -euo pipefail
cd "$(dirname "$0")/.."
root=$(realpath ../rattle)
pin=$(node -p "require('./upstreams.json')['anthropics/rattle']")
[[ $(git -C "$root" rev-parse HEAD) == "$pin" ]] || { echo "Expected Rattle $pin" >&2; exit 1; }
checker="$root/rattle/build/cargo/release/antt"
if [[ ! -x "$checker" ]]; then checker="$root/antt/target/debug/antt"; fi
test -x "$checker" || { echo 'Build stage 0 or the standalone AnTT checker first.' >&2; exit 1; }
project=$(mktemp -d)
trap 'rm -rf -- "$project"' EXIT
mkdir "$project/src"
cp sdk/specs/Lib.antt "$project/src/Model.antt"
cp tests/ModelProofs.antt "$project/src/Lib.antt"
node -e 'console.log(JSON.stringify({name:"sdk", mounts:{std:process.argv[1],native:process.argv[1]+"/native"}, "native-extensions":["nat"]}))' "$root/antt/lib" > "$project/antt-project.json"
cd "$project"
if [[ ${1:-} == --recheck ]]; then
  # Use a matched pair from the same Cargo build, starting with an empty cache.
  export ANTT_CACHE_DIR="$project/cache"
  mkdir "$ANTT_CACHE_DIR"
  "$root/antt/target/debug/antt" check src
  "$root/antt/target/debug/antt-core" --kernel both --allow-native-ext nat "$ANTT_CACHE_DIR"
else
  "$checker" check --no-cache src
fi
echo "AnTT model checked. Use tools/check.sh to check the Rattle implementation."
