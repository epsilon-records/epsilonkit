#!/bin/bash
set -euo pipefail
export MACOSX_DEPLOYMENT_TARGET=14.0
app=dist/EpsilonKit.app
if [[ ${1:-} == --public ]]; then
  app="$2/EpsilonKit.app"
  mkdir "$app"
fi
bin="$app/Contents/MacOS"
mkdir -p "$bin" "$app/Contents/Resources"
cat > "$app/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>EpsilonKit</string>
<key>CFBundleName</key><string>EpsilonKit</string>
<key>CFBundleIdentifier</key><string>co.epsilonkit.native.dogfood</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>0.1.0</string>
<key>CFBundleVersion</key><string>1</string>
<key>LSMinimumSystemVersion</key><string>14.0</string>
<key>NSHighResolutionCapable</key><true/>
</dict></plist>
PLIST
if [[ ${1:-} == --public ]]; then
  plutil -replace CFBundleIdentifier -string co.epsilonkit.native "$app/Contents/Info.plist"
  plutil -replace CFBundleShortVersionString -string "$3" "$app/Contents/Info.plist"
  plutil -replace CFBundleVersion -string "$3" "$app/Contents/Info.plist"
fi
plutil -lint "$app/Contents/Info.plist"
for arch in arm64 x86_64; do
  target="${arch}-apple-darwin"
  if [[ "$arch" = arm64 ]]; then target=aarch64-apple-darwin; fi
  swiftc -O -parse-as-library -target "$arch-apple-macosx14.0" mac/EpsilonKit.swift mac/Providers.swift -o "EpsilonKit-$arch"
  cargo build --release --locked --quiet --target "$target"
  cargo build --release --locked --quiet --target "$target" --manifest-path ../epsilonkit-tui/Cargo.toml
  cp "target/$target/release/epsilonkit-service" "epsilonkit-service-$arch"
  cp "../epsilonkit-tui/target/$target/release/epsilonkit-tui" "epsilonkit-tui-$arch"
done
for name in epsilonkit-service epsilonkit-tui EpsilonKit; do
  lipo -create "$name-arm64" "$name-x86_64" -output "$bin/$name"
  archs=$(/usr/bin/lipo -archs "$bin/$name")
  echo "$name $archs"
  [[ "$archs" == "arm64 x86_64" || "$archs" == "x86_64 arm64" ]]
  for arch in arm64 x86_64; do
    /usr/bin/lipo "$bin/$name" -thin "$arch" -output "$name-$arch.check"
    cmp "$name-$arch" "$name-$arch.check"
  done
  codesign --force --sign - "$bin/$name"
done
cp ../../LICENSE pair-slack.sh slack-manifest.yaml "$app/Contents/Resources/"
if [[ ${1:-} != --public ]]; then cp README.md "$app/Contents/Resources/"; fi
codesign --force --sign - "$app"
codesign --verify --deep --strict --verbose=2 "$app"
codesign -dv "$app" 2>&1 | grep Signature
python3 smoke.py "$bin/epsilonkit-service"
python3 -B test_reload.py "$bin/epsilonkit-service"
if [[ ${1:-} == --public ]]; then exit 0; fi
ditto -c -k --keepParent "$app" dist/EpsilonKit-dogfood.zip
shasum -a 256 dist/EpsilonKit-dogfood.zip
