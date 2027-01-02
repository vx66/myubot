const { ChannelType, PermissionFlagsBits } = require('discord.js');

function parseAlarmText(content) {
  const match = content.trim().match(/^!alarma\s+(\S+)(?:\s+([\s\S]*))?$/i);
  if (!match) throw new Error('Usa **!alarma HH:mm mensaje**, por ejemplo **!alarma 07:30 Hora de levantarse ♡**.');
  const text = match[2]?.trim() || '';
  if (text.length > 1000) throw new Error('El mensaje de la alarma puede tener hasta 1000 caracteres.');
  return { time: match[1], text };
}

async function resolveGeneralChannel(guild, configuredId) {
  const channels = await guild.channels.fetch();
  const me = await guild.members.fetchMe();
  const canSend = channel => channel?.type === ChannelType.GuildText &&
    channel.permissionsFor(me)?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages]);
  if (configuredId) {
    const channel = channels.get(configuredId);
    if (!canSend(channel)) throw new Error('Revisa GENERAL_CHANNEL_ID y mis permisos para ver y enviar mensajes en ese canal.');
    return channel;
  }
  const candidates = [...channels.values()].filter(channel => channel?.type === ChannelType.GuildText &&
    /(^|[^a-z0-9])general($|[^a-z0-9])/i.test(channel.name));
  if (candidates.length !== 1) {
    throw new Error('No encuentro un único canal #general. Configura GENERAL_CHANNEL_ID en Dokploy con la ID del chat general y vuelve a desplegar.');
  }
  if (!canSend(candidates[0])) throw new Error('Necesito permisos para ver y enviar mensajes en el chat general.');
  return candidates[0];
}

module.exports = { parseAlarmText, resolveGeneralChannel };
