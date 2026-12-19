#!/bin/bash
# Generate app icons from the hand-drawn iconset (masters in svg/)
# Produces: resources/build/icon.icns (macOS), resources/build/icon.png (fallback), resources/icon.png (Classic runtime icon), resources/build/icon.ico (Windows)
# resources/icon-dev-mac.png is not generated; export it from svg/icon-dev-mac-1024.svg at 256px.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(dirname "$(dirname "$SCRIPT_DIR")")"
ICONSET_DIR="$SCRIPT_DIR/icon.iconset"
BUILD_DIR="$PROJECT_DIR/resources/build"
RESOURCES_DIR="$PROJECT_DIR/resources"

echo "Compiling icon from $ICONSET_DIR..."

# The 16/32/64 slots are drawn for their size, so the iconset is packed as-is rather than downscaled.
iconutil -c icns "$ICONSET_DIR" -o "$BUILD_DIR/icon.icns"
echo "  -> resources/build/icon.icns"

cp "$ICONSET_DIR/icon_512x512@2x.png" "$BUILD_DIR/icon.png"
echo "  -> resources/build/icon.png (1024x1024)"

cp "$ICONSET_DIR/icon_256x256.png" "$RESOURCES_DIR/icon.png"
echo "  -> resources/icon.png (256x256)"

# #5357: Windows scales the safe-area-inset 1024px render into undersized taskbar/Open-with icons.
# Use the repo’s pngjs trim script to remove the inset, re-square with 2% margin and emit multi-size ICO,
# keeping committed output reproducible without ImageMagick.
node "$PROJECT_DIR/config/scripts/desktop-distribution/windows/trim-windows-icon-source.mjs"
echo "  -> resources/build/icon.ico (trimmed, filled multi-size ICO)"

echo "Done! Icons generated in resources/build/ and resources/"
