# Sourced by the fork scripts: loads the fork identity and the private credentials outside the repo.
FORK_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MOBILE_DIR="$(dirname "$FORK_DIR")"
REPO_DIR="$(dirname "$MOBILE_DIR")"
CONFIG_DIR="${ORCA_FORK_IOS_CONFIG_DIR:-$HOME/.config/orca-fork-ios}"

die() {
  echo "error: $*" >&2
  exit 1
}

set -a
# shellcheck source=ios-identity.env
. "$FORK_DIR/ios-identity.env"
[ -f "$CONFIG_DIR/credentials.env" ] || die "missing $CONFIG_DIR/credentials.env (see mobile/FORK.md)"
# shellcheck disable=SC1091
. "$CONFIG_DIR/credentials.env"
set +a

require_vars() {
  local name
  for name in "$@"; do
    [ -n "${!name:-}" ] || die "$name is not set in $CONFIG_DIR/credentials.env"
  done
}

require_file() {
  [ -f "$1" ] || die "missing $1 (see mobile/FORK.md)"
}
