#!/bin/bash
# ------------------------------------------------------------
#  Kaca — build & install
#  Cara pakai:  bash build.sh
# ------------------------------------------------------------
set -euo pipefail
cd "$(dirname "$0")"

APP="Kaca.app"
BOLD=$'\033[1m'; GREEN=$'\033[32m'; YELLOW=$'\033[33m'; RED=$'\033[31m'; RESET=$'\033[0m'

echo ""
echo "${BOLD}🕶  Membangun Kaca...${RESET}"

# 1) Cek versi macOS (butuh 13 Ventura ke atas)
MACOS_MAJOR=$(sw_vers -productVersion | cut -d. -f1)
if [ "$MACOS_MAJOR" -lt 13 ]; then
  echo "${RED}Kaca butuh macOS 13 (Ventura) atau lebih baru. Versi kamu: $(sw_vers -productVersion)${RESET}"
  exit 1
fi

# 2) Cek Xcode Command Line Tools (gratis)
if ! xcode-select -p >/dev/null 2>&1 || ! command -v swiftc >/dev/null 2>&1; then
  echo "${YELLOW}Xcode Command Line Tools belum terpasang.${RESET}"
  echo "Jendela instalasi akan muncul — klik 'Install', tunggu selesai (±5–15 menit),"
  echo "lalu jalankan lagi:  ${BOLD}bash build.sh${RESET}"
  xcode-select --install 2>/dev/null || true
  exit 1
fi

ARCH=$(uname -m)
echo "• Swift: $(swiftc --version 2>/dev/null | head -1)"
echo "• Arsitektur: $ARCH · macOS $(sw_vers -productVersion)"

# 3) Compile
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"

echo "• Compile (±1–3 menit, sekali saja)..."
if ! swiftc -O -parse-as-library -swift-version 5 \
    -target "${ARCH}-apple-macos13.0" \
    -module-name Kaca \
    Sources/*.swift \
    -o "$APP/Contents/MacOS/Kaca" 2> build-errors.log; then
  echo ""
  echo "${RED}❌ Compile gagal.${RESET} Detail error ada di file: build-errors.log"
  echo "   Kirim isi file itu ke Claude untuk diperbaiki:"
  echo ""
  grep -E "error:" build-errors.log | head -20 || true
  exit 1
fi

# 4) Bundle
cp Info.plist "$APP/Contents/Info.plist"
cp Resources/AppIcon.icns "$APP/Contents/Resources/AppIcon.icns"
codesign --force --deep --sign - "$APP" >/dev/null 2>&1 || true

# 5) Install ke /Applications (fallback ~/Applications)
pkill -x Kaca 2>/dev/null || true
sleep 0.5
DEST="/Applications"
if ! ( rm -rf "$DEST/$APP" 2>/dev/null && cp -R "$APP" "$DEST/" 2>/dev/null ); then
  DEST="$HOME/Applications"
  mkdir -p "$DEST"
  rm -rf "$DEST/$APP"
  cp -R "$APP" "$DEST/"
fi

echo ""
echo "${GREEN}${BOLD}✅ Selesai!${RESET} Kaca terpasang di: $DEST/$APP"
echo "   • Klik karakter berkacamata untuk membuka panel"
echo "   • Shortcut: Control + Option + K"
echo "   • Ikon kacamata di menu bar = buka / menu"
echo ""
open "$DEST/$APP"
