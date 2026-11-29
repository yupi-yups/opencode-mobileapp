# OpenCode Móvil

App Android para usar **opencode** desde el teléfono, con el estilo de las apps de IA: conversaciones con respuestas en vivo, proyectos, cambio de modelo y de modo (Construir / Planificar), permisos y preguntas del agente, todo en una interfaz oscura y limpia.

La app se **vincula con tu bot de Telegram**: le envías `/vincular` al bot, te responde con un código, lo copias y la app queda conectada. Desde ahí habla directo con opencode en tu computador, sin pasar por Telegram, para que todo sea rápido.

## 1. Lo que necesita tu computador

1. **opencode funcionando como servidor**, con contraseña y abierto a la red:

   ```bash
   OPENCODE_SERVER_PASSWORD=una-clave-segura opencode serve --hostname 0.0.0.0 --port 4096
   ```

2. **NetBird o Tailscale** (gratis) instalado y con sesión iniciada en el computador **y** en el teléfono, con la misma cuenta. Así el teléfono llega al computador desde cualquier lugar (también con datos móviles), de forma privada. No abras el puerto 4096 a internet.

## 2. Obtener el código de vinculación

- **Con el bot:** envíale `/vincular` y copia el código que empieza con `OCM1-`.
- **Sin el bot (mientras tanto):** en el computador, dentro de esta carpeta, ejecuta:

  ```bash
  OPENCODE_SERVER_PASSWORD=una-clave-segura node vincular/generar-codigo.mjs
  ```

  Detecta sola la dirección de NetBird o Tailscale. Copia el código que imprime y envíatelo al teléfono (por ejemplo, a tus "Mensajes guardados" de Telegram).

El código incluye la contraseña del servidor: no lo compartas con nadie.

## 3. Instalar la app en el teléfono

Cada vez que hay cambios en este repositorio, GitHub compila la app sola (pestaña **Actions**, tarda unos 15 minutos).

1. En el teléfono, abre la página de este repositorio en GitHub → **Releases** → la más reciente.
2. Descarga **OpenCode-Movil.apk** y ábrelo.
3. Si Android lo pide, permite "instalar apps de origen desconocido" para tu navegador.
4. Abre la app, pega el código y listo.

Las versiones nuevas se instalan encima de la anterior sin perder la vinculación.

## Cómo se usa

- **☰ (arriba a la izquierda):** tus conversaciones del proyecto actual, agrupadas por fecha. Mantén presionada una para renombrarla o eliminarla.
- **Nombre del proyecto (arriba al centro):** cambia de proyecto, crea uno nuevo (crea la carpeta en tu computador) o abre una carpeta existente.
- **Botón de modelo (junto a la caja de texto):** elige el modelo y el modo. *Construir* puede editar archivos; *Planificar* solo analiza.
- **■ mientras responde:** detiene a opencode.
- Cuando opencode pide permiso para algo (por ejemplo ejecutar un comando), aparece una tarjeta con **Permitir / Siempre / Rechazar**.

## Para desarrolladores

Expo (React Native) + TypeScript. Habla con la API HTTP de `opencode serve` y escucha `/global/event` (SSE) para el streaming.

```bash
npm install
npx tsc --noEmit
npx expo start
```

Formato del código de vinculación: `OCM1-` + base64url de `{"u": url, "n": usuario, "p": contraseña, "name": equipo, "bot": usuarioDelBot}`. La función `crearCodigo()` de `vincular/generar-codigo.mjs` lo genera y se puede importar desde el bot.
