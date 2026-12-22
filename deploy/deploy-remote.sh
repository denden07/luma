#!/usr/bin/env bash
set -Eeuo pipefail

release=${1:-}
if [[ ! $release =~ ^[a-f0-9]{12}-[a-f0-9]{12}$ ]]; then
  echo "Invalid release identifier." >&2
  exit 1
fi

archive="/var/lib/luma-deploy/incoming/$release.tar"
script="/var/lib/luma-deploy/incoming/$release.sh"
cache="/tmp/luma-npm-$release"
stage="/srv/luma-stage-$release"
previous="/srv/luma-previous-$release"
migration_marker="/var/lib/luma-deploy/migration-fingerprint"
stopped=0
migration_started=0
cutover_started=0

on_error() {
  local status=$?
  if (( status == 0 )); then status=1; fi
  trap - ERR HUP TERM
  echo "Deployment failed (exit $status). Release: $release" >&2
  if (( stopped && ! migration_started && ! cutover_started )); then
    echo "Migration has not started; attempting to restart the existing service." >&2
    systemctl start luma || echo "Could not restart luma; inspect systemctl status luma." >&2
  elif (( migration_started )); then
    echo "Migration was attempted. Do not blindly roll back; inspect the database and service." >&2
    echo "Check the local database backup; previous release: $previous; staging: $stage." >&2
  elif (( cutover_started )); then
    echo "Cutover was attempted; inspect the service and release paths before restarting." >&2
    echo "Check the local database backup; previous release: $previous; staging: $stage." >&2
  fi
  exit "$status"
}
trap on_error ERR HUP TERM

install -d -o root -g root -m 700 /run/luma-deploy
exec 9>/run/luma-deploy/lock
flock -n 9 || { echo "Another deployment is running." >&2; exit 1; }
test -f "$archive"
test -d /srv/luma/uploads
test ! -L /srv/luma
test ! -L /srv/luma/uploads
test -r /etc/luma/luma.env
test ! -e "$stage"
test ! -e "$previous"
test ! -e "$cache"
systemctl is-active --quiet luma
available=$(df -Pk /srv | awk 'NR == 2 { print $4 }')
if [[ ! $available =~ ^[0-9]+$ ]] || (( available < 2097152 )); then
  echo "At least 2 GB of free disk space is required for a deployment." >&2
  exit 1
fi

install -d -o luma -g luma -m 755 "$stage"
tar -xf "$archive" -C "$stage" --no-same-owner
test ! -e "$stage/uploads"
chown -R luma:luma "$stage"
cd "$stage"
migration_fingerprint=$(sha256sum server/db/migrate.ts server/db/*.sql /etc/luma/luma.env | sha256sum | cut -d ' ' -f 1)
r2_public_base_url=$(env -u STORAGE_PROVIDER -u R2_PUBLIC_BASE_URL node --env-file=/etc/luma/luma.env -e '
  const value = process.env.R2_PUBLIC_BASE_URL;
  if (value) {
    if (process.env.STORAGE_PROVIDER !== "r2") throw new Error("R2_PUBLIC_BASE_URL requires STORAGE_PROVIDER=r2");
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
      throw new Error("R2_PUBLIC_BASE_URL must be an HTTPS origin without a path");
    }
    process.stdout.write(url.origin);
  }
')
r2_static_base_url=
if [[ -n "$r2_public_base_url" ]]; then
  r2_static_base_url="$r2_public_base_url/codebase"
fi
runuser -u luma -- npm ci --include=dev --no-audit --no-fund --cache "$cache"
runuser -u luma -- env NODE_OPTIONS=--max-old-space-size=768 VITE_APP_MODE=production VITE_DATA_PROVIDER=local VITE_API_BASE_URL= VITE_R2_PUBLIC_BASE_URL="$r2_public_base_url" VITE_R2_STATIC_BASE_URL="$r2_static_base_url" npm run build
runuser -u luma -- env NODE_OPTIONS=--max-old-space-size=768 npm run build:server
if [[ -n "$r2_static_base_url" ]]; then
  runuser -u luma -- node --env-file=/etc/luma/luma.env deploy/upload-r2-images.mjs
fi
runuser -u luma -- npm cache clean --force --cache "$cache"
chown -R root:root "$stage"

echo "Stopping the app for database backup and deployment."
systemctl stop luma
stopped=1
echo "LUMA_LOCAL_BACKUP_REQUIRED"
IFS= read -r backup_status
if [[ $backup_status != BACKUP_OK ]]; then
  echo "Local database backup failed; stopping deployment." >&2
  false
fi

if [[ -f "$migration_marker" ]] && [[ $(<"$migration_marker") == "$migration_fingerprint" ]]; then
  echo "Migration inputs are unchanged since the last successful migration; skipping."
else
  migration_started=1
  rm -f -- "$migration_marker"
  runuser -u luma -- node --env-file=/etc/luma/luma.env node_modules/tsx/dist/cli.mjs server/db/migrate.ts
  printf '%s\n' "$migration_fingerprint" > "$migration_marker.partial"
  mv -f -- "$migration_marker.partial" "$migration_marker"
fi
cutover_started=1
mv -T /srv/luma "$previous"
mv -T "$stage" /srv/luma
mv -T "$previous/uploads" /srv/luma/uploads
systemctl start luma

healthy=0
for attempt in {1..20}; do
  if systemctl is-active --quiet luma &&
    curl -fsS --max-time 3 http://127.0.0.1:3000/api/health > /dev/null &&
    curl -fsS --max-time 3 http://localhost:8080/api/health > /dev/null; then
    healthy=1
    break
  fi
  sleep 2
done
if (( ! healthy )); then
  echo "The service did not become healthy." >&2
  false
fi

if [[ ! -d "$previous" || -L "$previous" || -e "$previous/uploads" || -L "$previous/uploads" ||
      ! -d /srv/luma/uploads || -L /srv/luma/uploads || $(realpath -e -- "$previous") != "$previous" ]]; then
  echo "Refusing to remove the previous release: its path or uploads are not in the expected state." >&2
  false
fi
rm -rf --one-file-system -- "$previous"
rm -f -- "$archive" "$script"
echo "Deployment healthy. Previous release removed."
echo "Database backup was saved on the deploying computer."
echo "Keep independent backups of PostgreSQL and R2."
