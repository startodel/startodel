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
On a machine without sudo, do not run scripts/agent-setup.sh. Use Node.js 26.13.1 from .nvmrc and pnpm via Corepack. Point DATABASE_URL and DATABASE_URL_TEST at any local PostgreSQL 18 or newer (uuidv7() is required; production runs PostgreSQL 19). Run pnpm db:migrate. Playwright screenshots need Chromium's system libraries: run "pnpm exec playwright install --with-deps chromium", or ask the machine owner to install them.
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

cluster_status() {
  pg_lsclusters --no-header 2>/dev/null | awk -v version="$pg_version" '$1 == version && $2 == "main" { print $4; exit }'
}

start_postgres() {
  if ! command -v pg_lsclusters >/dev/null 2>&1; then
    echo "PostgreSQL client tools are not installed. Run scripts/agent-setup.sh without --services." >&2
    exit 1
  fi
  local status
  status=$(cluster_status || true)
  if [[ -z "$status" ]]; then
    sudo pg_createcluster "$pg_version" main
    status=$(cluster_status || true)
  fi
  # policy-rc.d can deny service starts. pg_ctlcluster calls pg_ctl directly.
  if [[ "$status" != "online" ]]; then
    sudo pg_ctlcluster "$pg_version" main start
  fi
  local attempt
  for attempt in $(seq 1 50); do
    if pg_isready -q -h 127.0.0.1 -p 5432; then
      return
    fi
    sleep 0.2
  done
  echo "PostgreSQL ${pg_version} did not accept connections on 127.0.0.1:5432" >&2
  exit 1
}

database_exists() {
  sudo -u postgres psql -tAc "select 1 from pg_database where datname='${1}'" | grep -q 1
}

ensure_databases() {
  if ! sudo -u postgres psql -tAc "select 1 from pg_roles where rolname='startodel'" | grep -q 1; then
    sudo -u postgres psql -v ON_ERROR_STOP=1 -c "create role startodel login password 'startodel'"
  fi
  local name
  for name in startodel startodel_test; do
    if ! database_exists "$name"; then
      sudo -u postgres psql -v ON_ERROR_STOP=1 -c "create database ${name} owner startodel"
    fi
  done
}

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
export DATABASE_URL="postgresql://startodel:startodel@127.0.0.1:5432/startodel"
export DATABASE_URL_TEST="postgresql://startodel:startodel@127.0.0.1:5432/startodel_test"
EOF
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
if [[ "$services_only" -eq 0 ]]; then
  ensure_databases
fi
write_env
set -a
# shellcheck disable=SC1090
. "$env_file"
set +a
hash -r

if [[ "$services_only" -eq 0 ]]; then
  cd "$root"
  pnpm install --frozen-lockfile
  DATABASE_URL="$DATABASE_URL_TEST" pnpm db:migrate
  DATABASE_URL="$DATABASE_URL" pnpm db:migrate
fi

echo "PostgreSQL ${pg_version} is accepting connections."
echo "DATABASE_URL and DATABASE_URL_TEST are exported from ${env_file}."
