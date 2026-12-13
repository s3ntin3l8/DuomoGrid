#!/bin/sh
# Copies the repo's unchanged extension/extract.js into ios/Resources/ and builds Preprocess.js from it. Run by
# `make ios-sync` and by the SyncExtract target of every Xcode build. Both outputs are gitignored.
set -eu
ios=$(cd "$(dirname "$0")/.." && pwd)
mkdir -p "$ios/Resources"
cp "$ios/../extension/extract.js" "$ios/Resources/extract.js"
# NSExtensionJavaScriptPreprocessingFile takes one file, so the Safari wrapper is appended to a second copy.
cat "$ios/Resources/extract.js" "$ios/ShareExtension/preprocess-wrapper.js" > "$ios/Resources/Preprocess.js"
