# Sourced by the fork scripts: loads the fork identity, and reads credentials from 1Password into env without touching disk.
# shellcheck shell=bash disable=SC2034
FORK_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MOBILE_DIR="$(dirname "$FORK_DIR")"
REPO_DIR="$(dirname "$MOBILE_DIR")"
# Local state only (the gateway's SQLite, the release's app.json backup); credentials never go here.
CONFIG_DIR="${ORCA_FORK_IOS_CONFIG_DIR:-$HOME/.config/orca-fork-ios}"

die() {
  echo "error: $*" >&2
  exit 1
}

set -a
# shellcheck source=ios-identity.env
. "$FORK_DIR/ios-identity.env"
set +a

mkdir -p "$CONFIG_DIR" && chmod 700 "$CONFIG_DIR"

op_ref() {
  printf 'op://%s/%s/%s' "$ORCA_FORK_OP_VAULT" "$ORCA_FORK_OP_ITEM" "$1"
}

op_cli() {
  if [ -n "$ORCA_FORK_OP_ACCOUNT" ]; then
    op --account "$ORCA_FORK_OP_ACCOUNT" "$@"
  else
    op "$@"
  fi
}

# Usage: op_load VAR=field-or-file ... Reads every reference once, up front, and dies naming the first that fails.
op_load() {
  command -v op >/dev/null 2>&1 ||
    die "1Password CLI 'op' not found; install it (brew install 1password-cli) and see mobile/FORK.md"
  local pair name ref value account_hint=""
  [ -n "$ORCA_FORK_OP_ACCOUNT" ] && account_hint=" --account $ORCA_FORK_OP_ACCOUNT"
  for pair in "$@"; do
    name="${pair%%=*}"
    ref="$(op_ref "${pair#*=}")"
    # Read first: with app integration only a read prompts for Touch ID, and whoami just reports the session.
    if ! value="$(op_cli read "$ref")"; then
      op_cli whoami >/dev/null 2>&1 ||
        die "1Password CLI is not signed in, so $ref could not be read; run 'op signin$account_hint' and retry"
      die "could not read $ref from 1Password (see mobile/FORK.md)"
    fi
    [ -n "$value" ] || die "$ref is empty in 1Password"
    printf -v "$name" '%s' "$value"
    export "${name?}"
  done
}
