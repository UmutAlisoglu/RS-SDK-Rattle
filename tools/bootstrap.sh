#!/usr/bin/env bash
# Set up an adjacent, pinned checkout on Linux. Never reset an existing checkout.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $(uname -sm) == 'Linux x86_64' ]] || { echo 'Requires x86-64 Linux' >&2; exit 1; }
grep -qw avx2 /proc/cpuinfo || { echo 'Requires AVX2' >&2; exit 1; }
for tool in node git bazel gcc rustup; do command -v "$tool" >/dev/null; done
pin=$(node -p "require('./upstreams.json')['anthropics/rattle']")
if [[ ! -e ../rattle ]]; then
  git init ../rattle
  git -C ../rattle fetch --depth=1 https://github.com/anthropics/rattle.git "$pin"
  git -C ../rattle checkout --detach FETCH_HEAD
fi
cd ../rattle
[[ $(git rev-parse HEAD) == "$pin" ]] || { echo "Expected Rattle $pin" >&2; exit 1; }
git diff --exit-code HEAD --quiet || { echo 'Rattle checkout has tracked edits' >&2; exit 1; }
if [[ ! -x rattle/build/rattle ]]; then
  (cd antt && rustup target add x86_64-unknown-linux-musl)
  (cd rattle && ./bootstrap.sh)
fi
test -x rattle/build/rattle
