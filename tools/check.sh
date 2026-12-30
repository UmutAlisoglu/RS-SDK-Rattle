#!/usr/bin/env bash
# Run from a Linux checkout beside a trusted, pinned Rattle checkout.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $(uname -sm) == 'Linux x86_64' ]] || { echo 'Requires x86-64 Linux' >&2; exit 1; }
grep -qw avx2 /proc/cpuinfo || { echo 'Requires AVX2' >&2; exit 1; }
for tool in node bun git bazel gcc; do command -v "$tool" >/dev/null; done
pin=$(node -p "require('./upstreams.json')['anthropics/rattle']")
[[ $(git -C ../rattle rev-parse HEAD) == "$pin" ]] || { echo "Expected Rattle $pin" >&2; exit 1; }
[[ -x ../rattle/rattle/build/rattle ]] || { echo 'Bootstrap the compiler first (see README).' >&2; exit 1; }
(
  cd ../rattle/rattle
  echo hello | bazel run //tests/programs/cat | grep -Fx hello
  bazel test //tests/runner/stack:stack_test
)
bazel build //sdk:chop //replay:replay
bazel test //sdk:chop_test
node tests/replay.mjs "$(bazel info bazel-bin)/replay/replay"
bun tests/gateway.mjs "$(bazel info bazel-bin)/replay/replay"
