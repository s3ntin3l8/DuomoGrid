#!/bin/sh
# Copies the repo's unchanged extension/extract.js into the bundle at build time.
# For the share extension it also writes Preprocess.js = extract.js + the Safari
# preprocessing wrapper, because NSExtensionJavaScriptPreprocessingFile takes one file.
set -eu
SRC="$SRCROOT/../../extension/extract.js"
DEST="$TARGET_BUILD_DIR/$UNLOCALIZED_RESOURCES_FOLDER_PATH"
mkdir -p "$DEST"
cp "$SRC" "$DEST/extract.js"
if [ "${1:-}" = "extension" ]; then
  cat "$SRC" "$SRCROOT/ShareExtension/preprocess-wrapper.js" > "$DEST/Preprocess.js"
fi
