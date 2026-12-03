#!/bin/sh
cd -- "$(dirname -- "$0")" || exit 1
if command -v python3 >/dev/null 2>&1; then
  exec python3 iniciar.py
fi
printf '%s\n' 'Necesitas Python 3 para el lanzador. También puedes abrir index.html directamente en tu navegador para calcular.'
exit 1
