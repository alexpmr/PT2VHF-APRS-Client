#!/usr/bin/env bash
# Compila o Dire Wolf (modem AFSK 1200/9600) para ir DENTRO do .app do macOS.
#
# Assim o usuário de Mac não precisa de Homebrew nem de instalar o Dire Wolf à parte:
# o APRS Client liga e desliga o modem sozinho (pt2vhf_aprs/embedded_modem.py).
#
# - PortAudio e hidapi entram estáticos: o binário só depende de bibliotecas do sistema.
# - GPSD, hamlib e gpiod ficam desligados (o runner do GitHub tem Homebrew; nada dele pode vazar).
# - Única mudança no Dire Wolf: as portas KISS/AGW escutam só em 127.0.0.1 (sem aviso do
#   firewall do macOS e sem expor o TX do rádio na rede). O código-fonte modificado vai junto
#   no DMG (GPLv2), em third_party/.
#
# Saída: build-direwolf/out/direwolf  e  build-direwolf/out/direwolf-<ver>-source.tar.gz
set -euo pipefail

cd "$(dirname "$0")/.."
ROOT="$PWD"

DIREWOLF_VERSION="1.8.1"
DIREWOLF_COMMIT="a231971a652bfb574a4bae9a5d875fbce53d2267"
PORTAUDIO_TAG="v19.7.0"
PORTAUDIO_COMMIT="147dd722548358763a8b649b3e4b41dfffbcfbb6"
HIDAPI_TAG="hidapi-0.14.0"
HIDAPI_COMMIT="d3013f0af3f4029d82872c1a9487ea461a56dee4"
MACOS_TARGET="${MACOSX_DEPLOYMENT_TARGET:-11.0}"

WORK="$ROOT/build-direwolf"
SRC="$WORK/src"
PREFIX="$WORK/prefix"
OUT="$WORK/out"
rm -rf "$WORK"
mkdir -p "$SRC" "$PREFIX" "$OUT"

fetch() {  # repo tag commit dir
  git -c advice.detachedHead=false clone --quiet --depth 1 --branch "$2" "https://github.com/$1" "$SRC/$4"
  local got
  got="$(git -C "$SRC/$4" rev-parse HEAD)"
  if [[ "$got" != "$3" ]]; then
    echo "ERRO: $1 $2 aponta para $got, esperado $3" >&2
    exit 1
  fi
}

fetch PortAudio/portaudio "$PORTAUDIO_TAG" "$PORTAUDIO_COMMIT" portaudio
fetch libusb/hidapi "$HIDAPI_TAG" "$HIDAPI_COMMIT" hidapi
fetch wb2osz/direwolf "$DIREWOLF_VERSION" "$DIREWOLF_COMMIT" direwolf

common=(-DCMAKE_POLICY_VERSION_MINIMUM=3.5 -DCMAKE_BUILD_TYPE=Release -DCMAKE_OSX_DEPLOYMENT_TARGET="$MACOS_TARGET" -DCMAKE_INSTALL_PREFIX="$PREFIX")

cmake -S "$SRC/portaudio" -B "$WORK/b-portaudio" "${common[@]}" \
  -DPA_BUILD_SHARED=OFF -DPA_BUILD_STATIC=ON -DPA_LIBNAME_ADD_SUFFIX=OFF -DPA_USE_JACK=OFF
cmake --build "$WORK/b-portaudio" --config Release -j 4
cmake --install "$WORK/b-portaudio"

cmake -S "$SRC/hidapi" -B "$WORK/b-hidapi" "${common[@]}" -DBUILD_SHARED_LIBS=OFF -DHIDAPI_BUILD_HIDTEST=OFF
cmake --build "$WORK/b-hidapi" --config Release -j 4
cmake --install "$WORK/b-hidapi"

# KISS TCP e AGW só em 127.0.0.1 (o original usa INADDR_ANY).
for file in src/kissnet.c src/server.c; do
  sed -i '' 's/sockaddr.sin_addr.s_addr = INADDR_ANY;/sockaddr.sin_addr.s_addr = htonl(INADDR_LOOPBACK); \/* PT2VHF: so localhost *\//' "$SRC/direwolf/$file"
  grep -q 'htonl(INADDR_LOOPBACK)' "$SRC/direwolf/$file" || { echo "ERRO: patch localhost falhou em $file" >&2; exit 1; }
done

portaudio_lib="$(find "$PREFIX/lib" -name 'libportaudio*.a' | head -n1)"
hidapi_lib="$(find "$PREFIX/lib" -name 'libhidapi*.a' | head -n1)"
test -n "$portaudio_lib" && test -n "$hidapi_lib"
frameworks="-framework CoreAudio -framework AudioToolbox -framework AudioUnit -framework CoreFoundation -framework CoreServices -framework IOKit -framework AppKit"

cmake -S "$SRC/direwolf" -B "$WORK/b-direwolf" "${common[@]}" \
  -DPORTAUDIO_INCLUDE_DIRS="$PREFIX/include" -DPORTAUDIO_LIBRARIES="$portaudio_lib" \
  -DHIDAPI_INCLUDE_DIRS="$PREFIX/include/hidapi" -DHIDAPI_LIBRARIES="$hidapi_lib" \
  -DCMAKE_DISABLE_FIND_PACKAGE_GPSD=ON -DCMAKE_DISABLE_FIND_PACKAGE_hamlib=ON \
  -DCMAKE_DISABLE_FIND_PACKAGE_gpiod=ON -DCMAKE_DISABLE_FIND_PACKAGE_Avahi=ON \
  -DCMAKE_EXE_LINKER_FLAGS="$frameworks"
cmake --build "$WORK/b-direwolf" --config Release -j 4 --target direwolf

bin="$(find "$WORK/b-direwolf" -type f -name direwolf -perm -111 | head -n1)"
test -n "$bin"
cp "$bin" "$OUT/direwolf"
strip -x "$OUT/direwolf" || true

# Só bibliotecas do sistema: nada de /opt/homebrew, /usr/local ou da pasta de build.
echo "Dependências do direwolf:"
otool -L "$OUT/direwolf"
if otool -L "$OUT/direwolf" | tail -n +2 | awk '{print $1}' | grep -Ev '^(/usr/lib/|/System/Library/)'; then
  echo "ERRO: o direwolf depende de biblioteca fora do sistema (acima)." >&2
  exit 1
fi
"$OUT/direwolf" -h 2>&1 | head -n 3 || true

# Fonte correspondente (GPLv2), já com a mudança de localhost, sem os PDFs de documentação.
tar -czf "$OUT/direwolf-${DIREWOLF_VERSION}-pt2vhf-source.tar.gz" -C "$SRC" \
  --exclude 'direwolf/.git' --exclude 'direwolf/doc' --exclude '*.png' direwolf
cp "$SRC/direwolf/LICENSE" "$OUT/DIREWOLF_LICENSE.txt"
cp "$SRC/portaudio/LICENSE.txt" "$OUT/PORTAUDIO_LICENSE.txt"
cp "$SRC/hidapi/LICENSE-bsd.txt" "$OUT/HIDAPI_LICENSE.txt"
echo "Dire Wolf ${DIREWOLF_VERSION} pronto em $OUT"
