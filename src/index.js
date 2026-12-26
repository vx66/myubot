require('dotenv').config();
const fs = require('node:fs');
const path = require('node:path');
const { Client, Events, GatewayIntentBits, ChannelType, PermissionFlagsBits } = require('discord.js');
const { joinVoiceChannel, VoiceConnectionStatus, entersState } = require('@discordjs/voice');
const { formatDuration } = require('./time');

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
  if (live.connection.state.status !== VoiceConnectionStatus.Destroyed) live.connection.destroy();
}

async function connect(guildId) {
  if (stopping || !sessions[guildId] || runtime.has(guildId)) return;
  const session = sessions[guildId];
  const guild = await client.guilds.fetch(guildId);
  if (stopping || sessions[guildId] !== session || runtime.has(guildId)) return;
  const connection = joinVoiceChannel({
    channelId: session.channelId, guildId, adapterCreator: guild.voiceAdapterCreator,
    selfDeaf: true, selfMute: true,
  });
  const live = { connection, since: null };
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
    if (newState.status === VoiceConnectionStatus.Destroyed) runtime.delete(guildId);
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
const retryTimer = setInterval(() => { recover().catch(console.error); }, 15000);
const checkpointTimer = setInterval(() => {
  for (const guildId of runtime.keys()) account(guildId);
  save();
}, 10000);

function shutdown() {
  stopping = true;
  clearInterval(retryTimer);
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
