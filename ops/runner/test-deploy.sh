#!/usr/bin/env bash
# Run only on a disposable CI Engine, not a deployment host.
set -euo pipefail
source ops/runner/images.sh

work=$(mktemp -d)
project=runner-images-$$
compose() { docker compose -p "$project" -f "$work/test.json" "$@"; }
trap 'compose down >/dev/null; rm -rf "$work"' EXIT

# Check the actual resolved deployment, then keep the two image holders and
# replace the socket proxy with an inert marker that inherits its dependencies.
docker compose -f apps/runner/compose.yaml config --format json |
  jq -e --arg node "$node_image" --arg python "$python_image" '
    .services as $s |
    $s["runner-proxy"].depends_on as $deps |
    select($s.runner.depends_on["runner-proxy"].required and
      $s["node-image"].image == $node and $s["python-image"].image == $python and
      all("node-image", "python-image";
        $s[.].pull_policy == "always" and $deps[.].required and
        $deps[.].condition == "service_started" and $s[.].restart == "unless-stopped")) |
    {services: {
      "node-image": $s["node-image"], "python-image": $s["python-image"],
      marker: ($s["node-image"] + {
        depends_on: $deps, pull_policy: "never", entrypoint: ["/bin/true"], restart: "no"
      })
    }}' > "$work/ok.json"

# A failed pull must stop Compose before it can create the marker.
jq '.services["python-image"].image |= ("127.0.0.1:1/" + .)' "$work/ok.json" > "$work/test.json"
if compose up -d marker; then
  echo "Deployment succeeded despite an unreachable registry" >&2
  exit 1
fi
test -z "$(compose ps -aq marker)"

cp "$work/ok.json" "$work/test.json"
compose up -d marker
docker image inspect "$node_image" "$python_image" >/dev/null
test "$(docker wait "$(compose ps -aq marker)")" = 0
test "$(compose ps --status running --services | sort)" = $'node-image\npython-image'
