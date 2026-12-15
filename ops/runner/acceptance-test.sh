#!/usr/bin/env bash
# Run only from a trusted checkout on the target host. The test driver
# needs the local Engine socket. Sandbox containers never receive it.
set -euo pipefail

cd "$(dirname "$0")/../.."
source ops/runner/images.sh
gate=$(mktemp -d)
trap 'rm -rf "$gate"' EXIT
git archive HEAD | tar -x -C "$gate"
docker run --rm --pull=never -v "$gate":/w -w /w -v /var/run/docker.sock:/var/run/docker.sock \
  -e RUNNER_TEST_ENGINE=unix:///var/run/docker.sock "$node_image" \
  sh -c 'npm install --global pnpm@12.23.0 && pnpm install --frozen-lockfile && pnpm exec vp test run apps/runner/test/integration.test.ts --reporter=verbose --reporter=json --outputFile.json=gate.json'
# The integration suite normally skips without an Engine or runsc. Fail closed here.
docker run --rm --pull=never --network=none --read-only -v "$gate":/w:ro -w /w "$node_image" \
  node -e 'const r = require("./gate.json"); if (!r.success || !r.numTotalTests || r.numTotalTests !== r.numPassedTests) throw new Error("Runner gate failed or skipped")'
