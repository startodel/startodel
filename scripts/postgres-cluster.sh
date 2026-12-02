#!/usr/bin/env bash
# PostgreSQL provisioning for the local development setup.
cluster_field() {
  pg_lsclusters --no-header 2>/dev/null | awk -v version="$pg_version" -v field="$1" '$1 == version && $2 == "main" { print $field; exit }'
}

start_postgres() {
  if ! command -v pg_lsclusters >/dev/null 2>&1; then
    echo "PostgreSQL client tools are not installed. Run scripts/agent-setup.sh without --services." >&2
    exit 1
  fi
  local status
  status=$(cluster_field 4 || true)
  if [[ -z "$status" ]]; then
    sudo pg_createcluster "$pg_version" main
    status=$(cluster_field 4 || true)
  fi
  # policy-rc.d can deny service starts. pg_ctlcluster calls pg_ctl directly.
  if [[ "$status" != "online" ]]; then
    sudo pg_ctlcluster "$pg_version" main start
  fi
  pg_port=$(cluster_field 3)
  if [[ ! "$pg_port" =~ ^[0-9]+$ ]]; then
    echo "Missing port for PostgreSQL ${pg_version}/main" >&2
    return 1
  fi
  local attempt version_num
  for attempt in $(seq 1 50); do
    if pg_isready -q -h 127.0.0.1 -p "$pg_port"; then
      version_num=$(sudo -u postgres psql -p "$pg_port" -XAtqc 'show server_version_num')
      if [[ ! "$version_num" =~ ^[0-9]+$ ]] || (( version_num / 10000 != pg_version )); then
        echo "Expected PostgreSQL $pg_version on port $pg_port, got server_version_num=$version_num" >&2
        return 1
      fi
      return 0
    fi
    sleep 0.2
  done
  echo "PostgreSQL ${pg_version} did not accept connections on 127.0.0.1:$pg_port" >&2
  exit 1
}

database_exists() {
  sudo -u postgres psql -p "$pg_port" -XtAc "select 1 from pg_database where datname='${1}'" | grep -q 1
}

ensure_databases() {
  if ! sudo -u postgres psql -p "$pg_port" -XtAc "select 1 from pg_roles where rolname='startodel'" | grep -q 1; then
    sudo -u postgres psql -p "$pg_port" -X -v ON_ERROR_STOP=1 -c "create role startodel login password 'startodel'"
  fi
  local name
  for name in startodel_lab startodel_test; do
    if ! database_exists "$name"; then
      sudo -u postgres psql -p "$pg_port" -X -v ON_ERROR_STOP=1 -c "create database ${name} owner startodel"
    fi
  done
}

database_exports() {
  cat <<EOF
export DATABASE_URL="postgresql://startodel:startodel@127.0.0.1:${pg_port}/startodel_lab"
export DATABASE_URL_TEST="postgresql://startodel:startodel@127.0.0.1:${pg_port}/startodel_test"
EOF
}
