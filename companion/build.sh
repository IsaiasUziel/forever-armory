#!/bin/sh
set -eu

cd "$(dirname "$0")"

bundle="dist/Forever Armory.app"
contents="$bundle/Contents"
icon_source="../public/icons/icon-512.png"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
trap 'exit 1' INT TERM HUP

export CARGO_TARGET_DIR="$PWD/target"
export MACOSX_DEPLOYMENT_TARGET="$(plutil -extract LSMinimumSystemVersion raw Info.plist)"
cargo build --release --locked
version="$(cargo pkgid | sed 's/.*[#@]//')"

iconset="$work/AppIcon.iconset"
mkdir "$iconset"
for size in 16 32 128 256 512; do
  for scale in 1 2; do
    pixels=$((size * scale))
    [ "$pixels" -le 512 ] || continue
    suffix=""
    [ "$scale" -eq 1 ] || suffix="@2x"
    artwork=$((pixels * 824 / 1024))
    sips --resampleHeightWidth "$artwork" "$artwork" "$icon_source" --out "$work/artwork.png" >/dev/null
    sips --padToHeightWidth "$pixels" "$pixels" "$work/artwork.png" \
      --out "$iconset/icon_${size}x${size}$suffix.png" >/dev/null
  done
done

rm -rf "$bundle"
mkdir -p "$contents/MacOS" "$contents/Resources"
cp target/release/forever-armory "$contents/MacOS/"
cp Info.plist "$contents/"
plutil -replace CFBundleShortVersionString -string "$version" "$contents/Info.plist"
iconutil --convert icns --output "$contents/Resources/AppIcon.icns" "$iconset"
codesign --force --sign - "$bundle"

echo "Built $PWD/$bundle"
