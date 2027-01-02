# MyuBot ♡

Bot de Discord en Node.js que permanece en un canal de voz hasta recibir `!desconectar`, aunque no queden personas. No necesita reproducir audio para permanecer conectado. Los mensajes kawaii se envían al canal de texto donde se ejecuta el comando.

## Comandos

- `!comandos`: muestra en Discord la guía completa de comandos, con su función, ejemplos y la zona horaria configurada.
- `!conectar`: entra al canal de voz de quien lo escribe. Si esa persona no está en voz, elige el canal accesible con más usuarios humanos. Si todos están vacíos, entra al primero accesible según el orden del servidor. No entra a canales Stage.
- `!desconectar`: cualquier persona del servidor puede detener la sesión desde un canal de texto que el bot pueda leer. Responde con el tiempo acumulado de conexión activa.
- `!alarma 07:30 Hora de levantarse ♡`: programa una alarma **diaria** con mensaje personalizado, en formato de 24 horas. El texto es opcional (máximo 1000 caracteres). Hay una alarma por servidor; programar otra reemplaza la anterior.
- `!alarma`: consulta la alarma y su próxima ejecución.
- `!alarma parar`: detiene el sonido actual sin eliminar la programación diaria.
- `!alarma cancelar`: elimina la alarma y detiene el sonido actual.

Las alarmas usan **America/Santiago** de forma predeterminada, siguiendo los cambios de horario de Chile. Opcionalmente configura `TIME_ZONE=America/Santiago` en Dokploy. No uses un desplazamiento fijo GMT-3 si quieres seguir la hora local durante todo el año.

La alarma emite pitidos durante 10 segundos en el canal donde esté MyuBot y publica el mensaje personalizado en el **chat general**, aunque el comando se haya escrito en otro canal. Busca un único canal de texto cuyo nombre contenga la palabra `general` (admite emojis). Si tiene otro nombre o hay varios, añade `GENERAL_CHANNEL_ID=ID_DEL_CANAL` en Environment de Dokploy y despliega. Puedes copiar la ID con el modo desarrollador de Discord activado, haciendo clic derecho en el canal → Copiar ID. Esta variable elige un canal de un servidor concreto; para otros servidores se puede dejar vacía y usar la búsqueda por nombre.

La confirmación y `!alarma` muestran el canal de destino. MyuBot necesita permisos para **Ver canal** y **Enviar mensajes** en ese canal. Los avisos no activan menciones. Las alarmas creadas antes de esta actualización conservan el destino anterior: vuelve a programarlas para enviarlas al general y añadirles texto.

Para el sonido necesita el permiso **Speak / Hablar** y no estar silenciada por el servidor. No conecta al bot automáticamente: si está fuera de voz, solo avisa por texto en general, incluyendo el mensaje personalizado. Cualquier persona que pueda usar los comandos puede modificar o cancelar la alarma del servidor.

Las alarmas se guardan en `data/alarms.json`, dentro del mismo volumen persistente de Dokploy. Si el proceso estuvo apagado, las alarmas vencidas hace más de un minuto no suenan tarde y se reprograman para el siguiente día; se envía un aviso por texto al volver. Si una hora no existe por un cambio de horario, se usa su próxima aparición real. La precisión depende del proceso y de Discord; no es una alarma de emergencia.

Hay una sesión independiente por servidor. Repetir `!conectar` no reinicia el contador ni cambia de canal. No abandona canales vacíos y reintenta las conexiones caídas cada 15 segundos, además de los intentos internos de la biblioteca. Un movimiento por un administrador actualiza el canal guardado. Si lo expulsan del voice, intentará regresar mientras tenga permisos. Para detenerlo de forma persistente, usa `!desconectar`.

Guarda sesiones en `data/sessions.json` cada 10 segundos y al desconectarse. Tras reiniciar el proceso, regresa al canal guardado incluso si está vacío. El tiempo con el proceso apagado o sin conexión de voz no se suma. Un cierre abrupto puede perder hasta unos 10 segundos desde el último guardado. Mantén la carpeta `data` al actualizar el VPS y ejecuta una sola instancia del bot.

La permanencia depende de que el VPS, Discord, la red y los permisos estén disponibles. Los rankings o bots de niveles pueden excluir bots o canales vacíos: MyuBot no garantiza que otro sistema otorgue horas o experiencia.

## Crear la aplicación en Discord

1. Abre el [Discord Developer Portal](https://discord.com/developers/applications), crea una aplicación llamada **MyuBot** y abre **Bot**. Configura también el nombre del usuario del bot como **MyuBot**.
2. Copia su token con **Reset Token**. Guárdalo únicamente en `.env`; no lo publiques ni lo compartas.
3. En **Bot → Privileged Gateway Intents**, activa **Message Content Intent** para leer los comandos `!`. No se requiere el intent privilegiado de miembros ni de presencia.
4. En **OAuth2 → URL Generator**, selecciona el scope `bot`. Añade **View Channels**, **Send Messages**, **Read Message History**, **Connect** y **Speak**. Abre el enlace generado e invita al bot a tu servidor. No necesita Administrador.
5. Verifica que los permisos específicos del canal también permitan ver y conectar al bot. Escribe los comandos en canales de texto normales donde pueda responder.

## Ejecutar localmente

Requiere **Node.js 22.12 o posterior**; se recomienda Node.js 24 LTS.

```powershell
npm install
Copy-Item .env.example .env
```

Edita `.env` y sustituye el ejemplo por el token real:

```dotenv
DISCORD_TOKEN=tu_token_real
```

```powershell
npm start
```

Cuando aparezca el mensaje de inicio en consola, escribe `!conectar` en Discord. Para validar el código: `npm run check` y `npm test`.

## Dokploy

El proyecto incluye un `Dockerfile` para desplegarlo como **Application** desde un repositorio Git.

1. Sube el proyecto a un repositorio Git, incluyendo `Dockerfile`, `.dockerignore` y `package-lock.json`. No subas `.env`, `node_modules` ni `data`.
2. Crea un proyecto en Dokploy y añade una **Application** llamada `myubot`. Configura el repositorio y la rama.
3. Selecciona el tipo de construcción **Dockerfile**: archivo `Dockerfile`, contexto `.` y etapa de construcción vacía. Conserva el comando de inicio de la imagen.
4. En **Environment**, añade `DISCORD_TOKEN=tu_token_real` y guarda. Es una variable de ejecución; no la configures como argumento de construcción ni hace falta crear un archivo `.env`.
5. En **Advanced → Mounts**, añade un **Volume Mount** con nombre `myubot-data` y ruta de montaje `/app/data`. Este volumen conserva las sesiones entre despliegues. El contenedor ejecuta Node como usuario `node` (UID 1000); un volumen previamente existente debe permitirle escribir en esa ruta.
6. Mantén **una réplica**. En la configuración de actualizaciones de Swarm, usa orden **stop-first** para evitar que dos instancias usen simultáneamente el mismo token y archivo de sesiones.
7. No configures dominio, puertos publicados ni comprobaciones HTTP de salud: este bot no sirve una web. Necesita salida a Internet por HTTPS/WebSocket y UDP para voz.
8. Pulsa **Deploy**. En los logs debe aparecer que el bot está online. Prueba `!conectar` y después `!desconectar` en Discord.

Dokploy gestiona el proceso del contenedor; no instales también el servicio systemd para este despliegue. Para actualizaciones, sube los cambios al repositorio y vuelve a desplegar conservando el volumen. Si ya estabas ejecutando MyuBot en tu ordenador, detén esa instancia antes de desplegar.

## VPS Linux con systemd (alternativa a Dokploy)

Instala Node.js 24 LTS y sube el proyecto a `/opt/myubot` sin `node_modules` ni tu `.env` local. Estos pasos usan un usuario dedicado llamado `myubot` y requieren acceso sudo:

```bash
sudo useradd --system --home-dir /opt/myubot --shell /usr/sbin/nologin myubot
cd /opt/myubot
sudo npm ci --omit=dev
sudo cp .env.example .env
sudo nano .env
sudo mkdir -p data
sudo chown -R myubot:myubot /opt/myubot
sudo chmod 600 .env
command -v node
```

El servicio usa `/usr/bin/node`. Si `command -v node` devuelve otra ruta, ajusta `ExecStart` en `deploy/myubot.service` a la ruta absoluta accesible para el usuario `myubot`.

```bash
sudo cp deploy/myubot.service /etc/systemd/system/myubot.service
sudo systemctl daemon-reload
sudo systemctl enable --now myubot
sudo systemctl status myubot
sudo journalctl -u myubot -f
```

Se inicia al encender el VPS y se reinicia si el proceso termina. Para actualizar archivos, usa `sudo systemctl stop myubot`, conserva `.env` y `data`, instala dependencias con `sudo npm ci --omit=dev` y ejecuta `sudo systemctl start myubot`.

La conexión de voz necesita salida de red por HTTPS/WebSocket y UDP hacia Discord. Si el bot está online pero no entra en voz, revisa permisos, firewall y los registros. La implementación usa [discord.js y su biblioteca de voz](https://discordjs.guide/voice/voice-connections).
