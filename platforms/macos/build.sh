#!/bin/zsh
# Builds the Mac app into build/. Needs Xcode's command line tools and the Node that runs this project; downloads nothing.
#   npm run build:mac
# SIGN_AS names a certificate to sign with; otherwise the first one on this Mac is used, or none.
set -euo pipefail
here=${0:A:h}; root=${here:h:h}
cd $root
name=$(node -p 'require("./core/config.ts").APP_NAME')
version=$(node -p 'require("./package.json").version ?? "0.1.0"')
node_bin=$(node -p 'process.execPath')
arch=$(node -p 'process.arch === "x64" ? "x86_64" : process.arch')
if otool -L "$node_bin" | tail -n +2 | grep -qvE '^\s+(/usr/lib|/System/Library)/'; then
  echo "This Node uses libraries from outside macOS, so it cannot be copied into an app. Use the build from nodejs.org." >&2; exit 1
fi
out=${1:-build} # another folder can be given
app="$out/$name.app"; inside="$app/Contents"; work=$(mktemp -d); trap 'rm -rf $work' EXIT
rm -rf "$app"
mkdir -p "$inside/MacOS" "$inside/Helpers" "$inside/Resources/app/platforms/macos"

swiftc -O -parse-as-library -swift-version 5 -target $arch-apple-macos14.0 -o "$inside/MacOS/app" $here/{App,Core,Places,SettingsWindow}.swift
swift $here/Icon.swift $work/icon.iconset
iconutil -c icns -o "$inside/Resources/icon.icns" $work/icon.iconset
cp "$node_bin" "$inside/Helpers/node"
license=${node_bin:A:h:h}/LICENSE; [[ -f $license ]] && cp $license "$inside/Resources/Node-LICENSE.txt"
cp -R core server ui package.json "$inside/Resources/app/"
cp $here/platform.css "$inside/Resources/app/platforms/macos/"
cat > "$inside/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>$name</string>
  <key>CFBundleIdentifier</key><string>local.course-studio</string>
  <key>CFBundleExecutable</key><string>app</string>
  <key>CFBundleIconFile</key><string>icon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$version</string>
  <key>CFBundleVersion</key><string>$version</string>
  <key>LSMinimumSystemVersion</key><string>14.0</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.education</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict></plist>
PLIST
sign=${SIGN_AS:-$(security find-identity -v -p codesigning | awk '/[0-9]+\)/{print $2; exit}')}
codesign --force --options runtime --entitlements $here/node.entitlements --sign "${sign:--}" "$inside/Helpers/node"
codesign --force --options runtime --sign "${sign:--}" "$app"
codesign --verify --deep --strict "$app"
echo "Built $app ($(du -sh "$app" | cut -f1 | tr -d ' '))"
