#!/usr/bin/env bash
# Runs the push gateway on this Mac for the fork app: SQLite, APNs production/sandbox by token, no FCM.
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/common.sh"

port="${ORCA_FORK_PUSH_PORT:-8787}"
export PORT="$port"
# The desktop signs its gateway origin into every handshake, so ORCA_PUSH_GATEWAY_URL must match this exactly.
export ORCA_PUSH_PUBLIC_URL="${ORCA_FORK_PUSH_PUBLIC_URL:-http://127.0.0.1:$port}"
export ORCA_PUSH_DATA_DIR="$CONFIG_DIR/push-data"
export ORCA_PUSH_APNS_TOPIC="$IOS_BUNDLE_IDENTIFIER"
# Required by the gateway's config; the fork ships no Android build, so FCM is never called.
export ORCA_PUSH_FCM_PROJECT_ID=orca-fork-no-fcm
unset ORCA_PUSH_DATABASE_URL

apns_key="$CONFIG_DIR/apns-key.p8"
if [ -f "$apns_key" ]; then
  require_vars APPLE_TEAM_ID APNS_KEY_ID
  ORCA_PUSH_APNS_KEY="$(cat "$apns_key")"
  export ORCA_PUSH_APNS_KEY
  export ORCA_PUSH_APNS_KEY_ID="$APNS_KEY_ID"
  export ORCA_PUSH_APPLE_TEAM_ID="$APPLE_TEAM_ID"
elif [ "${ORCA_FORK_PUSH_ALLOW_NO_APNS:-}" = "1" ]; then
  echo "warning: $apns_key not found; starting without APNs, so iOS pushes will fail" >&2
else
  die "missing $apns_key (set ORCA_FORK_PUSH_ALLOW_NO_APNS=1 to start without it)"
fi

cd "$REPO_DIR/cloud"
if [ "${ORCA_FORK_PUSH_SKIP_BUILD:-}" != "1" ]; then
  # pnpm records its own installer in this lockfile on every run; put the file back as it was.
  lock_backup="$(mktemp)"
  cp pnpm-lock.yaml "$lock_backup"
  [ -d node_modules ] || pnpm install --frozen-lockfile --reporter=silent
  pnpm --silent build:libs >/dev/null
  pnpm --silent --filter @orca-cloud/push build >/dev/null
  cp "$lock_backup" pnpm-lock.yaml && rm -f "$lock_backup"
fi
echo "Fork push gateway: topic $ORCA_PUSH_APNS_TOPIC, data $ORCA_PUSH_DATA_DIR"
echo "Start the fork desktop with ORCA_PUSH_GATEWAY_URL=$ORCA_PUSH_PUBLIC_URL"
exec node apps/push/dist/index.js
