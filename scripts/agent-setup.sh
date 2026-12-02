#!/usr/bin/env bash
# Idempotent development setup: Node.js 26.13.1, pnpm, and PostgreSQL 19.
# Full run installs packages, creates the databases, and applies migrations.
# --services only starts PostgreSQL. Use that on later boots.
# Without passwordless sudo, and when not root, print manual setup steps and exit 0.
set -euo pipefail

root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
services_only=0
if [[ "${1:-}" == "--services" ]]; then
  services_only=1
elif [[ -n "${1:-}" ]]; then
  echo "Usage: scripts/agent-setup.sh [--services]" >&2
  exit 2
fi

# Probe passwordless sudo before apt or any later sudo use.
# Root, and a successful probe, keep the install path.
if [[ "$(id -u)" -ne 0 ]] && ! sudo -n true >/dev/null 2>&1; then
  cat <<'EOF'
On a machine without sudo, do not run scripts/agent-setup.sh. Use Node.js 26.13.1 from .nvmrc and pnpm via Corepack. Use separate PostgreSQL 18+ databases for DATABASE_URL (lab) and DATABASE_URL_TEST (HTTP tests). Run pnpm db:migrate. Install Playwright Chromium with "pnpm --filter @startodel/web exec playwright install chromium" and ask the machine owner for any missing system libraries.
EOF
  exit 0
fi

export DEBIAN_FRONTEND=noninteractive
export COREPACK_HOME=/usr/local/share/corepack
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0
node_version=26.13.1
pnpm_version=12.23.0
pg_version=19
node_prefix="/usr/local/lib/nodejs/node-v${node_version}-linux-x64"
env_file=/etc/profile.d/startodel.sh

install_node() {
  if [[ -x "${node_prefix}/bin/node" ]] && [[ "$("${node_prefix}/bin/node" -v)" == "v${node_version}" ]]; then
    return
  fi
  sudo apt-get update
  sudo apt-get install -y ca-certificates curl xz-utils
  local archive
  archive=$(mktemp)
  curl -fsSL "https://nodejs.org/dist/v${node_version}/node-v${node_version}-linux-x64.tar.xz" -o "$archive"
  sudo mkdir -p /usr/local/lib/nodejs
  sudo tar -xJf "$archive" -C /usr/local/lib/nodejs
  rm -f "$archive"
}

link_node_bins() {
  local cmd
  for cmd in node npm npx corepack pnpm pnpx; do
    if [[ -e "${node_prefix}/bin/${cmd}" ]]; then
      sudo ln -sfn "${node_prefix}/bin/${cmd}" "/usr/local/bin/${cmd}"
    fi
  done
}

install_pnpm() {
  # The official Node.js tarball does not ship Corepack. The Docker image installs this version.
  # sudo's default PATH does not include the Node prefix, and `corepack enable` looks itself up there.
  # Prepare pnpm as the current user. A root-owned Corepack cache is invisible to later commands.
  local node_path="${node_prefix}/bin:${PATH}"
  if [[ ! -x "${node_prefix}/bin/corepack" ]]; then
    sudo env PATH="$node_path" "${node_prefix}/bin/npm" install --global corepack@0.36.0
  fi
  sudo env PATH="$node_path" COREPACK_HOME="$COREPACK_HOME" COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    "${node_prefix}/bin/corepack" enable
  sudo mkdir -p "$COREPACK_HOME"
  sudo chown "$(id -u):$(id -g)" "$COREPACK_HOME"
  env PATH="$node_path" COREPACK_HOME="$COREPACK_HOME" COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    "${node_prefix}/bin/corepack" prepare "pnpm@${pnpm_version}" --activate
  link_node_bins
}

install_postgres() {
  if dpkg -s "postgresql-${pg_version}" >/dev/null 2>&1; then
    return
  fi
  sudo apt-get update
  sudo apt-get install -y ca-certificates curl postgresql-common
  sudo /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y
  sudo apt-get install -y "postgresql-${pg_version}"
}

. "$root/scripts/postgres-cluster.sh"

write_env() {
  local tmp
  tmp=$(mktemp)
  cat >"$tmp" <<'EOF'
# Local PostgreSQL created by scripts/agent-setup.sh.
# Credentials match docker-compose.yml and .env.example.
if [[ "${PATH%%:*}" != "/usr/local/bin" ]]; then
  PATH="/usr/local/bin:${PATH}"
fi
export PATH
export COREPACK_HOME=/usr/local/share/corepack
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0
EOF
  database_exports >>"$tmp"
  sudo cp "$tmp" "$env_file"
  sudo chmod 644 "$env_file"
  rm -f "$tmp"
  local bashrc="${HOME}/.bashrc"
  local marker="# startodel development environment"
  # Append so this runs after version managers that prepend an older Node.
  if [[ -f "$bashrc" ]] && ! grep -qF "$marker" "$bashrc"; then
    printf '\n%s\n[ -f %s ] && . %s\n' "$marker" "$env_file" "$env_file" >>"$bashrc"
  fi
}

if [[ "$services_only" -eq 0 ]]; then
  install_node
  link_node_bins
  install_pnpm
  install_postgres
fi

start_postgres
echo "PostgreSQL ${pg_version} is accepting connections."
if [[ "$services_only" -eq 1 ]]; then
  # An existing install may still use the original development database.
  # Switch its environment only when the full setup has provisioned the lab.
  exit 0
fi

ensure_databases
write_env
set -a
# shellcheck disable=SC1090
. "$env_file"
set +a
hash -r

cd "$root"
pnpm install --frozen-lockfile
DATABASE_URL="$DATABASE_URL_TEST" pnpm db:migrate
pnpm db:migrate
pnpm --filter @startodel/web exec playwright install --with-deps chromium

echo "DATABASE_URL and DATABASE_URL_TEST are exported from ${env_file}."
