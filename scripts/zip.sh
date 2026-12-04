#!/bin/sh
# Construit dist/carbweb-chrome-<version>.zip pour le Chrome Web Store : seulement les fichiers de l'extension.
set -e
cd "$(dirname "$0")/.."
VERSION=$(node -p "require('./manifest.json').version")
OUT="dist/carbweb-chrome-$VERSION.zip"
mkdir -p dist
rm -f "$OUT"
zip -qr -X "$OUT" manifest.json _locales src icons/icon-16.png icons/icon-32.png icons/icon-48.png icons/icon-128.png -x '*.DS_Store'
echo "$OUT"
unzip -l "$OUT" | tail -1
