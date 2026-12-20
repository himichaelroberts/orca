#!/usr/bin/env bash
# Builds the fork iOS app on this Mac and uploads it to TestFlight. See mobile/FORK.md.
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/common.sh"

op_load APPLE_TEAM_ID=APPLE_TEAM_ID ASC_KEY_ID=ASC_KEY_ID ASC_ISSUER_ID=ASC_ISSUER_ID asc_key_pem=asc-api-key.p8
# fastlane takes the key base64-encoded; encode it in memory and drop the PEM.
# shellcheck disable=SC2154 # asc_key_pem is set by op_load
ASC_API_KEY_P8="$(printf '%s\n' "$asc_key_pem" | base64 | tr -d '\n')"
export ASC_API_KEY_P8
unset asc_key_pem

# Use full Xcode without touching the system-wide xcode-select choice.
if [ -z "${DEVELOPER_DIR:-}" ]; then
  export DEVELOPER_DIR="${ORCA_FORK_XCODE:-/Applications/Xcode.app}/Contents/Developer"
fi
[ -d "$DEVELOPER_DIR" ] || die "Xcode not found at $DEVELOPER_DIR (set ORCA_FORK_XCODE to its .app path)"
xcodebuild -version >/dev/null || die "xcodebuild failed; open Xcode once to finish installing it"

ruby -e 'exit(Gem::Version.new(RUBY_VERSION) >= Gem::Version.new("3.1") ? 0 : 1)' ||
  die "Ruby $(ruby -e 'print RUBY_VERSION') is too old; put Homebrew Ruby first on PATH (see mobile/FORK.md)"

export FASTLANE_SKIP_UPDATE_CHECK=1 FASTLANE_HIDE_CHANGELOG=1 FASTLANE_OPT_OUT_USAGE=1
export ORCA_IOS_APS_ENVIRONMENT=production
# Metro's release transform of the Mermaid module needs more than the default heap.
export NODE_OPTIONS="--max-old-space-size=4096"
export BUNDLE_FROZEN=true

cd "$MOBILE_DIR"
# prepare_release_version writes the next build number into app.json; keep the checkout clean.
cp app.json "$CONFIG_DIR/.app.json.release-backup"
trap 'cp "$CONFIG_DIR/.app.json.release-backup" app.json && rm -f "$CONFIG_DIR/.app.json.release-backup"' EXIT

pnpm install --frozen-lockfile
bundle install
bundle exec fastlane ios prepare_release_version
npx expo prebuild --platform ios --no-install --clean
(cd ios && bundle exec pod install)
bundle exec fastlane ios fork_build_and_upload
echo "Uploaded. TestFlight shows the build to internal testers once App Store Connect finishes processing (5-30 min)."
