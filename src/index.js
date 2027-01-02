require('dotenv').config();
const fs = require('node:fs');
const path = require('node:path');
const { Client, Events, GatewayIntentBits, ChannelType, PermissionFlagsBits } = require('discord.js');
const { joinVoiceChannel, VoiceConnectionStatus, entersState, createAudioPlayer, createAudioResource, StreamType, NoSubscriberBehavior, AudioPlayerStatus } = require('@discordjs/voice');
const { formatDuration } = require('./time');
const { nextOccurrence, alarmStream, ALARM_SOUNDS, validateSound, consumeAlarm } = require('./alarms');
const { parseAlarmText, parseDuration } = require('./alarm-text');
const { createSafebooru } = require('./safebooru');
const randomSafebooruImage = createSafebooru();
const timeZone = process.env.TIME_ZONE || 'America/Santiago';
nextOccurrence('00:00', timeZone); // Validar la zona al arrancar.

if (!process.env.DISCORD_TOKEN || process.env.DISCORD_TOKEN === 'pega_aqui_el_token_del_bot') {
  console.error('Configura DISCORD_TOKEN en el archivo .env. Consulta README.md.');
  process.exit(1);
}

const stateFile = path.join(__dirname, '..', 'data', 'sessions.json');
let sessions = {};
if (fs.existsSync(stateFile)) {
  // No sobrescribir un archivo dañado: debe revisarse antes de arrancar.
  sessions = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  for (const session of Object.values(sessions)) {
    if (!session || typeof session.channelId !== 'string' || !Number.isFinite(session.elapsedMs)) {
      throw new Error('Sesión inválida en data/sessions.json');
    }
  }
}
const runtime = new Map();
const alarmsFile = path.join(__dirname, '..', 'data', 'alarms.json');
const alarms = fs.existsSync(alarmsFile) ? JSON.parse(fs.readFileSync(alarmsFile, 'utf8')) : {};
for (const alarm of Object.values(alarms)) {
  if (!alarm || !Number.isFinite(alarm.nextAt) || typeof alarm.textChannelId !== 'string') throw new Error('Alarma inválida en data/alarms.json');
  nextOccurrence(alarm.time, alarm.zone);
  // Las alarmas antiguas reciben el nuevo efecto kawaii sin perder su horario.
  alarm.sound ??= 'nya';
  alarm.duration ??= 10;
  alarm.repeat ??= 'diaria';
  if (!['una', 'diaria'].includes(alarm.repeat)) throw new Error('Repetición inválida en data/alarms.json');
  validateSound(alarm.sound, alarm.duration);
}
function saveAlarms() {
  fs.mkdirSync(path.dirname(alarmsFile), { recursive: true });
  fs.writeFileSync(`${alarmsFile}.tmp`, JSON.stringify(alarms, null, 2));
  fs.renameSync(`${alarmsFile}.tmp`, alarmsFile);
}
const locks = new Set();
let stopping = false;
const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent, GatewayIntentBits.GuildVoiceStates],
  allowedMentions: { parse: [], repliedUser: false },
});

function save() {
  fs.mkdirSync(path.dirname(stateFile), { recursive: true });
  const temporary = `${stateFile}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(sessions, null, 2));
  fs.renameSync(temporary, stateFile);
}

function account(guildId) {
  const live = runtime.get(guildId);
  if (live?.since !== null && live?.since !== undefined && sessions[guildId]) {
    const now = performance.now();
    sessions[guildId].elapsedMs += now - live.since;
    live.since = now;
  }
}

function destroy(guildId) {
  const live = runtime.get(guildId);
  if (!live) return;
  account(guildId);
  runtime.delete(guildId);
  live.player.stop(true);
  if (live.connection.state.status !== VoiceConnectionStatus.Destroyed) live.connection.destroy();
}

async function connect(guildId) {
  if (stopping || !sessions[guildId] || runtime.has(guildId)) return;
  const session = sessions[guildId];
  const guild = await client.guilds.fetch(guildId);
  if (stopping || sessions[guildId] !== session || runtime.has(guildId)) return;
  const connection = joinVoiceChannel({
    channelId: session.channelId, guildId, adapterCreator: guild.voiceAdapterCreator,
    selfDeaf: true, selfMute: false,
  });
  const player = createAudioPlayer({ behaviors: { noSubscriber: NoSubscriberBehavior.Stop } });
  player.on('error', error => console.error(`Audio ${guildId}:`, error.message));
  connection.subscribe(player);
  const live = { connection, player, since: null };
  runtime.set(guildId, live);
  connection.on('error', error => console.error(`Voz ${guildId}:`, error.message));
  connection.on('stateChange', (oldState, newState) => {
    if (runtime.get(guildId) !== live) return;
    if (oldState.status === VoiceConnectionStatus.Ready) {
      account(guildId);
      live.since = null;
      save();
    }
    if (newState.status === VoiceConnectionStatus.Ready) live.since = performance.now();
    if (newState.status === VoiceConnectionStatus.Disconnected) {
      // Permitir que la biblioteca recupere cambios de servidor o de canal.
      Promise.any([
        entersState(connection, VoiceConnectionStatus.Signalling, 5000),
        entersState(connection, VoiceConnectionStatus.Connecting, 5000),
      ]).catch(() => {
        if (runtime.get(guildId) === live) destroy(guildId);
      });
    }
    if (newState.status === VoiceConnectionStatus.Destroyed) {
      player.stop(true);
      runtime.delete(guildId);
    }
  });
  try {
    await entersState(connection, VoiceConnectionStatus.Ready, 30000);
  } catch (error) {
    if (runtime.get(guildId) === live) destroy(guildId);
    throw error;
  }
}

client.once(Events.ClientReady, () => {
  console.log(`${client.user.tag} está online (｡･ω･｡)ﾉ♡`);
  recover();
});

async function recover() {
  if (stopping || !client.isReady()) return;
  for (const guildId of Object.keys(sessions)) {
    if (locks.has(guildId) || runtime.has(guildId)) continue;
    locks.add(guildId);
    try { await connect(guildId); }
    catch (error) { console.error(`Reintento ${guildId}:`, error.message); }
    finally { locks.delete(guildId); }
  }
}

client.on(Events.MessageCreate, async message => {
  if (!message.guild || message.author.bot || stopping) return;
  const command = message.content.trim().toLowerCase();
  if (command === '!danboru') {
    try {
      const me = message.guild.members.me || await message.guild.members.fetchMe();
      if (!message.channel.permissionsFor(me)?.has(PermissionFlagsBits.EmbedLinks)) {
        await message.reply('Necesito el permiso **Insertar enlaces / Embed Links** en este canal para mostrar imágenes~ ♡');
        return;
      }
      const image = await randomSafebooruImage();
      await message.reply({
        content: '¡Una imagen de Safebooru para ti! (｡･ω･｡)ﾉ♡',
        embeds: [{
          title: `Safebooru · #${image.id}`,
          url: image.postUrl,
          image: { url: image.imageUrl },
          color: 0xf3a6cf,
          footer: { text: 'Clasificación General según Safebooru · Clic en el título para ver el original' },
        }],
      });
    } catch (error) {
      console.error('Safebooru:', error.message);
      await message.reply(error.message).catch(() => {});
    }
    return;
  }
  if (command === '!comandos') {
    await message.reply({ content: [
      '🌸 **Comandos de MyuBot** (｡･ω･｡)ﾉ♡',
      '',
      '**!conectar** — Entra a tu voice o al canal accesible con más personas; si todos están vacíos, al primero disponible. Se queda hasta **!desconectar**. Repetirlo no reinicia el contador.',
      '',
      '**!desconectar** — Sale de voz y muestra el tiempo conectado. Conserva la alarma pendiente.',
      '',
      '**!alarma HH:mm [opciones] mensaje** — Programa una alarma, hora de 24 horas, texto opcional (1000 caracteres). Una por servidor; una nueva reemplaza la anterior.',
      'Ejemplo: `!alarma 07:30 --sonido magia --duracion 30s Hora de levantarse ♡`',
      'Opciones antes del mensaje: **--sonido** nya/magia/laser/arcade/digital y **--duracion** 1s a 300s (o 1m a 5m). Por defecto: nya, 10s.',
      '**--repetir una**: solo la próxima vez que llegue esa hora (mañana si ya pasó). **--repetir diaria**: todos los días. Por defecto: diaria.',
      `Zona: **${timeZone}**. Suena en mi voice y avisa en el canal donde se programó. Sin voice, solo avisa por texto.`,
      '',
      '**!alarma sonidos** — Lista los sonidos.',
      '**!alarma probar magia 5s** — Prueba un sonido en mi voice sin cambiar la alarma. Duración opcional, por defecto 5s.',
      '',
      '**!alarma** — Consulta hora, mensaje, sonido, duración, canal y próxima ejecución.',
      '',
      '**!alarma parar** — Detiene el sonido actual sin cancelar futuras ejecuciones.',
      '',
      '**!alarma cancelar** — Elimina la alarma pendiente y detiene el sonido actual.',
      '',
      '**!comandos** — Muestra esta guía.',
      '**!danboru** — Imagen aleatoria General de Safebooru en este canal, con enlace al original. Espera 5s entre peticiones. Requiere **Insertar enlaces**.',
      '',
      '♡ Todos pueden usarlos. Necesito leer y responder en el canal; para sonar, **Hablar / Speak** y no estar silenciada.',
    ].join('\n') }).catch(error => console.error('Ayuda:', error.message));
    return;
  }
  if (command.split(/\s+/)[0] === '!alarma') {
    try { await handleAlarm(message); }
    catch (error) { await message.reply(error.message).catch(() => {}); }
    return;
  }
  if (!['!conectar', '!desconectar'].includes(command)) return;
  const guildId = message.guild.id;
  const reply = content => message.reply({ content });
  if (locks.has(guildId)) {
    await reply('Estoy preparando mi conexión, espera un momentito~ (｡•́︿•̀｡)').catch(console.error);
    return;
  }
  locks.add(guildId);
  try {
    if (command === '!desconectar') {
      if (!sessions[guildId]) return await reply('Ya estoy fuera del voice~ (˘ω˘)');
      destroy(guildId);
      const duration = formatDuration(sessions[guildId].elapsedMs);
      delete sessions[guildId];
      save();
      return await reply(`¡Hasta prontito! (づ｡◕‿‿◕｡)づ ♡\nEstuve conectada **${duration}**.`);
    }
    if (sessions[guildId]) {
      return await reply(`Ya tengo mi lugar en <#${sessions[guildId].channelId}>~ ♡ ${runtime.get(guildId)?.connection.state.status === VoiceConnectionStatus.Ready ? '(｡･ω･｡)' : 'Estoy intentando reconectarme.'}`);
    }
    await message.guild.channels.fetch();
    const member = await message.guild.members.fetch(message.author.id);
    const me = await message.guild.members.fetchMe();
    const eligible = channel => channel.type === ChannelType.GuildVoice &&
      channel.permissionsFor(me)?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect]) &&
      (!channel.userLimit || channel.members.size < channel.userLimit || channel.permissionsFor(me).has(PermissionFlagsBits.MoveMembers));
    let channel = member.voice.channel;
    if (channel && !eligible(channel)) {
      return await reply('No puedo entrar a tu canal: revisa mis permisos y que haya espacio~ (｡•́︿•̀｡)');
    }
    if (!channel) {
      channel = message.guild.channels.cache.filter(eligible)
        .sort((a, b) => b.members.filter(person => !person.user.bot).size - a.members.filter(person => !person.user.bot).size || a.rawPosition - b.rawPosition)
        .first();
    }
    if (!channel) return await reply('No encuentro un canal de voz al que pueda entrar~ Revisa mis permisos y que haya espacio. (｡•́︿•̀｡)');
    sessions[guildId] = { channelId: channel.id, elapsedMs: 0 };
    save();
    try { await connect(guildId); }
    catch (error) {
      console.error('Conexión inicial:', error.message);
      return await reply('No pude conectar todavía; seguiré intentando cada 15 segundos~ Usa !desconectar para cancelar. (｡•́︿•̀｡)');
    }
    await reply(`¡Conectada a <#${channel.id}>! ヾ(≧▽≦*)o ♡\nMe quedaré aquí aunque se vayan todos, hasta que alguien escriba **!desconectar**.`);
  } catch (error) {
    console.error('Comando:', error.message);
    await reply('Algo salió mal~ Revisa mis permisos y el registro del VPS. (｡•́︿•̀｡)').catch(() => {});
  } finally { locks.delete(guildId); }
});

client.on(Events.VoiceStateUpdate, (previous, current) => {
  if (current.id !== client.user?.id || !sessions[current.guild.id]) return;
  // Si un administrador mueve al bot, conservar su nuevo canal al reconectar.
  if (current.channelId && current.channelId !== previous.channelId) {
    sessions[current.guild.id].channelId = current.channelId;
    save();
  }
});
client.on(Events.Error, error => console.error('Discord:', error.message));
async function handleAlarm(message) {
  const args = message.content.trim().split(/\s+/).slice(1);
  const guildId = message.guild.id;
  if (args.length === 1 && args[0].toLowerCase() === 'sonidos') {
    return message.reply(`🔔 **Sonidos de MyuBot** ♡\n${Object.entries(ALARM_SOUNDS).map(([name, description]) => `**${name}** — ${description}`).join('\n')}\nPrueba: **!alarma probar nya 5s**. Necesito estar conectada a voz.`);
  }
  if (args[0]?.toLowerCase() === 'probar') {
    if (args.length < 2 || args.length > 3) throw new Error('Usa **!alarma probar nya 5s**.');
    const sound = args[1].toLowerCase();
    const duration = args[2] ? parseDuration(args[2]) : 5;
    validateSound(sound, duration);
    const live = playableVoice(guildId);
    live.player.play(createAudioResource(alarmStream(sound, duration), { inputType: StreamType.Raw }));
    try { await entersState(live.player, AudioPlayerStatus.Playing, 5000); }
    catch (error) { live.player.stop(true); throw error; }
    return message.reply(`Probando **${sound}** durante **${duration}s**~ ♡ Usa **!alarma parar** para detenerlo. Tu alarma programada no cambia.`);
  }
  if (args.length === 1 && args[0].toLowerCase() === 'cancelar') {
    delete alarms[guildId];
    saveAlarms();
    runtime.get(guildId)?.player.stop(true);
    return message.reply('Alarma cancelada~ (˘ω˘) ♡');
  }
  if (args.length === 1 && args[0].toLowerCase() === 'parar') {
    runtime.get(guildId)?.player.stop(true);
    return message.reply(`Sonido detenido~ ${alarms[guildId] ? 'La alarma pendiente sigue programada.' : 'No hay ninguna alarma pendiente.'} ♡`);
  }
  if (!args.length) {
    const alarm = alarms[guildId];
    return message.reply(alarm
      ? `⏰ Alarma **${alarm.repeat === 'una' ? 'una sola vez' : 'todos los días'}** a las **${alarm.time}** (${alarm.zone}). Próxima: <t:${Math.floor(alarm.nextAt / 1000)}:F>. Aviso en <#${alarm.textChannelId}>.\nSonido: **${alarm.sound}**, duración: **${alarm.duration}s**.\n${alarm.text || '¡Es la hora de la alarma! ♡'}\nUsa **!alarma cancelar** para eliminarla o **!alarma parar** para detener el sonido.`
      : 'Usa **!alarma 07:30 --repetir una --sonido nya --duracion 30s Hora de levantarse ♡**. Repetición: **una** o **diaria** (predeterminada). Consulta **!comandos**.');
  }
  const { time, text, sound, duration, repeat } = parseAlarmText(message.content);
  const nextAt = nextOccurrence(time, timeZone);
  alarms[guildId] = { time, text, sound, duration, repeat, zone: timeZone, nextAt, textChannelId: message.channel.id };
  saveAlarms();
  await message.reply(`¡Alarma programada **${repeat === 'una' ? 'una sola vez' : 'todos los días'}** a las **${time}** (${timeZone})! ⏰ (｡･ω･｡)ﾉ♡\nPróxima: <t:${Math.floor(nextAt / 1000)}:F>. Publicaré el aviso en <#${message.channel.id}>:\n${text || '¡Es la hora de la alarma! ♡'}\nSonido: **${sound}**, durante **${duration}s** si estoy conectada a voz. Reemplaza cualquier alarma anterior de este servidor.`);
}

function playableVoice(guildId) {
  const live = runtime.get(guildId);
  const me = client.guilds.cache.get(guildId)?.members.me;
  const voice = me?.voice;
  if (!live || live.connection.state.status !== VoiceConnectionStatus.Ready || !voice?.channel) {
    throw new Error('No estoy conectada a voz. Usa **!conectar** antes de probar un sonido~ ♡');
  }
  if (voice.serverMute || voice.selfMute || voice.suppress || !voice.channel.permissionsFor(me)?.has(PermissionFlagsBits.Speak)) {
    throw new Error('Necesito permiso **Hablar / Speak** y no estar silenciada para sonar.');
  }
  return live;
}

async function notifyAlarm(channelId, content) {
  try {
    const channel = await client.channels.fetch(channelId);
    if (channel?.isTextBased()) await channel.send({ content, allowedMentions: { parse: [] } });
  } catch (error) { console.error('Aviso de alarma:', error.message); }
}

let checkingAlarms = false;
async function checkAlarms() {
  if (stopping || !client.isReady() || checkingAlarms) return;
  checkingAlarms = true;
  try {
    const now = Date.now();
    for (const [guildId, alarm] of Object.entries(alarms)) {
      if (alarm.nextAt > now) continue;
      const missed = now - alarm.nextAt > 60000;
      // Guardar antes de reproducir para evitar duplicados al reiniciar.
      consumeAlarm(alarms, guildId, now);
      saveAlarms();
      const notify = content => notifyAlarm(alarm.textChannelId,
        `${content}\n${alarm.text || '¡Es la hora de la alarma! ♡'}`);
      if (missed) {
        await notify(`⏰ La alarma de las ${alarm.time} venció mientras no podía atenderla. No sonará tarde; ${alarm.repeat === 'una' ? 'era de una sola vez y se ha eliminado' : 'sigue programada para cada día'}. (｡•́︿•̀｡)`);
        continue;
      }
      const live = runtime.get(guildId);
      const guild = client.guilds.cache.get(guildId);
      const me = guild?.members.me;
      const voice = me?.voice;
      if (!live || live.connection.state.status !== VoiceConnectionStatus.Ready || !voice?.channel) {
        await notify('⏰ ¡Es la hora de la alarma! No pude sonar porque no estoy conectada a voz~ (｡•́︿•̀｡)');
        continue;
      }
      if (voice.serverMute || voice.selfMute || voice.suppress || !voice.channel.permissionsFor(me)?.has(PermissionFlagsBits.Speak)) {
        await notify('⏰ ¡Es la hora! No puedo sonar: revisa que tenga permiso **Hablar / Speak** y que no esté silenciada. (｡•́︿•̀｡)');
        continue;
      }
      try {
        live.player.play(createAudioResource(alarmStream(alarm.sound, alarm.duration), { inputType: StreamType.Raw }));
        await entersState(live.player, AudioPlayerStatus.Playing, 5000);
        await notify(`⏰ ¡Es la hora! Alarma en <#${voice.channelId}>~ ヾ(≧▽≦*)o ♡`);
      } catch (error) {
        live.player.stop(true);
        console.error('Reproducción de alarma:', error.message);
        await notify('⏰ Es la hora, pero falló el sonido. Revisa los logs del VPS~ (｡•́︿•̀｡)');
      }
    }
  } finally { checkingAlarms = false; }
}
const alarmTimer = setInterval(() => { checkAlarms().catch(console.error); }, 1000);
const retryTimer = setInterval(() => { recover().catch(console.error); }, 15000);
const checkpointTimer = setInterval(() => {
  for (const guildId of runtime.keys()) account(guildId);
  save();
}, 10000);

function shutdown() {
  stopping = true;
  clearInterval(retryTimer);
  clearInterval(alarmTimer);
  clearInterval(checkpointTimer);
  for (const guildId of runtime.keys()) destroy(guildId);
  save();
  client.destroy();
}
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
client.login(process.env.DISCORD_TOKEN).catch(error => {
  console.error('No se pudo iniciar sesión:', error.message);
  shutdown();
  process.exitCode = 1;
});
