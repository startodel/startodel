#!/usr/bin/env bash
set -euo pipefail

fail() {
  echo "$*" >&2
  exit 1
}

[[ $EUID == 0 ]] || fail "Run as root."
[[ $(uname -s) == Linux ]] || fail "The Runner requires Linux."
dpkg --compare-versions "$(uname -r)" ge 5.9 || fail "The Runner requires Linux 5.9 or newer."
arch=$(dpkg --print-architecture)
[[ $arch == amd64 || $arch == arm64 ]] || fail "Unsupported architecture: $arch"
command -v docker >/dev/null || fail "Install Docker Engine first."
unset DOCKER_CONTEXT
export DOCKER_HOST=unix:///var/run/docker.sock
docker info >/dev/null

read -r _ image < "$(dirname "$0")/../../apps/runner/Dockerfile"
[[ $image =~ ^node:[^@[:space:]]+@sha256:[a-f0-9]{64}$ ]] ||
  fail "Expected a digest-pinned Node image in the Runner Dockerfile."

changed=0
keyring=/usr/share/keyrings/gvisor-archive-keyring.gpg
source_file=/etc/apt/sources.list.d/gvisor.list
repo=https://storage.googleapis.com/gvisor/releases
entry="deb [arch=$arch signed-by=$keyring] $repo release main"
export NEEDRESTART_MODE=l

if [[ ! -e $keyring ]]; then
  if ! command -v curl >/dev/null || ! command -v gpg >/dev/null || [[ ! -s /etc/ssl/certs/ca-certificates.crt ]]; then
    apt-get update
    apt-get install -y ca-certificates curl gnupg
  fi
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  curl -fsSL https://gvisor.dev/archive.key -o "$tmp/archive.key"
  gpg --homedir "$tmp" --batch --dearmor -o "$tmp/key.gpg" "$tmp/archive.key"
  # Require exactly one primary key, even if the download contains extra keys.
  fingerprint=$(gpg --homedir "$tmp" --batch --with-colons --show-keys "$tmp/key.gpg" |
    awk -F: '$1 == "pub" { primary = 1 } primary && $1 == "fpr" { print $10; primary = 0 }')
  [[ $fingerprint == 6F1DF85E3A71C24918E727D56FC6D554E32BD943 ]] ||
    fail "Unexpected gVisor signing key fingerprint. Aborting."
  install -m 0644 "$tmp/key.gpg" "$keyring"
  changed=1
fi

if [[ ! -e $source_file ]]; then
  printf '%s\n' "$entry" > "$source_file"
  changed=1
elif ! grep -Fxq "$entry" "$source_file"; then
  fail "Check $source_file. Expected: $entry"
fi

# The release index rotates. Recognize older upstream builds even after apt updates.
installed=$(dpkg-query -W -f='${db:Status-Status} ${Maintainer}' runsc 2>/dev/null || true)
if [[ $installed != 'installed The gVisor Authors <gvisor-dev@googlegroups.com>' ]]; then
  apt-get update
  version=$(apt-cache madison runsc | awk -v repo="$repo" '$5 == repo && $6 == "release/main" { print $3; exit }')
  [[ -n $version ]] || fail "No runsc package found in the gVisor repository."
  apt-get install -y "runsc=$version"
  changed=1
fi

docker_runtimes() {
  docker info --format '{{range $name, $_ := .Runtimes}}{{$name}} {{end}}'
}

# The package registers runsc itself when daemon.json already exists.
runtimes=$(docker_runtimes)
if [[ " $runtimes " != *" runsc "* ]]; then
  runsc install --clobber=false
  systemctl reload docker || fail "Docker reload failed. A restart is a manual decision."
  changed=1
  for _ in {1..5}; do
    sleep 1
    runtimes=$(docker_runtimes)
    [[ " $runtimes " == *" runsc "* ]] && break
  done
  [[ " $runtimes " == *" runsc "* ]] ||
    fail "Docker still lacks runsc after reload. Check daemon.json and Docker logs. A restart is a manual decision."
fi

if ! docker image inspect "$image" >/dev/null 2>&1; then
  docker pull "$image"
  changed=1
fi

runsc --version
echo "Runtimes: $runtimes"
stat -c 'DOCKER_SOCKET_GID=%g' /var/run/docker.sock
if [[ $changed == 0 ]]; then
  echo "Runner host already configured. No changes."
fi
