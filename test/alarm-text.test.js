const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ChannelType } = require('discord.js');
const { parseAlarmText, resolveGeneralChannel } = require('../src/alarm-text');

function channel(id, name, permitted = true, type = ChannelType.GuildText) {
  return { id, name, type, permissionsFor: () => ({ has: () => permitted }) };
}
function guild(...channels) {
  return { channels: { fetch: async () => new Map(channels.map(item => [item.id, item])) }, members: { fetchMe: async () => ({}) } };
}

test('conserva mayúsculas, emojis y saltos del mensaje; el texto es opcional', () => {
  assert.deepEqual(parseAlarmText('!alarma 07:30 Hora de levantarse ♡\n¡Vamos!'), { time: '07:30', text: 'Hora de levantarse ♡\n¡Vamos!' });
  assert.deepEqual(parseAlarmText('!alarma 07:30'), { time: '07:30', text: '' });
  assert.throws(() => parseAlarmText(`!alarma 07:30 ${'x'.repeat(1001)}`));
});

test('busca el chat general aunque tenga emojis y excluye canales de voz', async () => {
  const general = channel('1', '💬・general');
  assert.equal(await resolveGeneralChannel(guild(channel('2', 'general', true, ChannelType.GuildVoice), general)), general);
});

test('permite elegir general por ID y rechaza destinos ambiguos o sin permisos', async () => {
  const first = channel('1', 'general');
  const second = channel('2', 'general-chat');
  assert.equal(await resolveGeneralChannel(guild(first, second), '2'), second);
  await assert.rejects(resolveGeneralChannel(guild(first, second)));
  await assert.rejects(resolveGeneralChannel(guild(channel('1', 'general', false))));
  await assert.rejects(resolveGeneralChannel(guild(first), 'inexistente'));
});
