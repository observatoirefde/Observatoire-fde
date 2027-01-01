#!/bin/bash
# Ouvre le site sur cet ordinateur seulement (http://localhost:8000). Fermer cette fenêtre arrête le site local.
cd "$(dirname "$0")/.." || exit 1
( sleep 2; open "http://localhost:8000/" ) &
echo "Site local : http://localhost:8000/ (fermer cette fenêtre pour l'arrêter)"
if xcode-select -p >/dev/null 2>&1 && command -v python3 >/dev/null; then python3 -m http.server 8000 --bind 127.0.0.1
else /usr/bin/ruby -run -e httpd . -p 8000 -b 127.0.0.1
fi
