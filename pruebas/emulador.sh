#!/usr/bin/env bash
# Prueba automática en un emulador Android: instala la app, la vincula con un
# opencode de prueba y toca los mismos botones que usaría una persona.
# Si la app se cierra en algún paso, lo anota y guarda el registro del sistema.
set -u
PKG=app.opencodemovil
OUT=pruebas-salida
mkdir -p "$OUT"
CODE=$(cat codigo.txt)

# Cada comando tiene un límite de tiempo para que la prueba nunca se quede colgada.
A() { timeout 25 adb "$@"; }
alive() { A shell pidof "$PKG" >/dev/null 2>&1; }
shot() { A exec-out screencap -p > "$OUT/$1.png" 2>/dev/null; }
dump() { : > "$OUT/ui.xml"; A shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; A shell cat /sdcard/ui.xml > "$OUT/ui.xml" 2>/dev/null; }
find_el() { dump; python3 pruebas/buscar.py "$OUT/ui.xml" "$1"; }
tap() {
  local xy
  xy=$(find_el "$1")
  if [ -z "$xy" ]; then echo "  no se encontró: $1"; return 1; fi
  A shell input tap $xy
}
launch() { A shell am start -W -a android.intent.action.VIEW -d "opencodemovil://vincular/$CODE" "$PKG" >/dev/null; }
wait_for() {
  local t=${2:-60}
  for _ in $(seq 1 "$t"); do
    [ -n "$(find_el "$1")" ] && return 0
    sleep 2
  done
  return 1
}
ensure_main() {
  if [ -z "$(find_el btn-menu)" ]; then
    launch
    wait_for btn-menu 15 || echo "  la pantalla principal no aparece"
  fi
}
check() {
  sleep 4
  shot "$1"
  if alive; then
    echo "RESULTADO $1: OK"
  else
    echo "RESULTADO $1: SE CERRO"
    A logcat -d -b crash > "$OUT/crash-$1.txt" 2>/dev/null
  fi
}

finish() {
  A logcat -d > "$OUT/logcat.txt" 2>/dev/null
  A logcat -d -b crash > "$OUT/crash.txt" 2>/dev/null
  
  echo
  echo "================ ERRORES DEL SISTEMA ================"
  cat "$OUT/crash.txt"
  grep -E "FATAL EXCEPTION|AndroidRuntime|ReactNativeJS|E ReactNative|Fatal signal|libc  |DEBUG   |Exception|Error:" "$OUT/logcat.txt" | grep -v "Choreographer" | tail -250
  echo "====================================================="
  exit 0
}
# Si se acaba el tiempo, igual se guarda el registro del sistema.
trap finish TERM INT

A logcat -c
echo "$(date +%T) == Instalando"
timeout 180 adb install -r OpenCode-Movil.apk
echo "$(date +%T) == Abriendo con enlace de vinculación"
launch
if wait_for btn-menu 40; then echo "RESULTADO vincular: OK"; else echo "RESULTADO vincular: NO LLEGÓ A LA PANTALLA PRINCIPAL"; fi
shot 00-inicio

echo "$(date +%T) == Paso 1: tocar la caja de mensajes"
ensure_main
tap input
check 01-caja-de-texto
A shell input text "hola"
check 01b-escribir
A shell input keyevent 4
sleep 2

echo "$(date +%T) == Paso 2: abrir el menú de modelo"
ensure_main
tap btn-model
check 02-modelo
A shell input keyevent 4
sleep 2

echo "$(date +%T) == Paso 3: abrir proyectos"
ensure_main
tap btn-project
check 03-proyectos
A shell input keyevent 4
sleep 2

echo "$(date +%T) == Paso 4: abrir el menú lateral"
ensure_main
tap btn-menu
check 04-menu
tap drawer-project && check 04b-menu-proyectos && A shell input keyevent 4
sleep 2
A shell input keyevent 4
sleep 2

echo "$(date +%T) == Paso 5: enviar un mensaje"
ensure_main
tap input
sleep 1
A shell input text "Hola%sdesde%sel%semulador"
sleep 1
tap btn-send
sleep 15
check 05-mensaje

finish
