const { test } = require('node:test');
const assert = require('node:assert/strict');
const { nextOccurrence, consumeAlarm } = require('../src/alarms');
const { alarmStream, loadAlarmPcm } = require('../src/alarm-audio');
const { createAudioResource, StreamType } = require('@discordjs/voice');

test('usa la próxima hora de Santiago y pasa al día siguiente si ya pasó', () => {
  const now = Date.parse('2026-12-26T10:00:00Z');
  assert.equal(nextOccurrence('07:30', 'America/Santiago', now), Date.parse('2026-12-26T10:30:00Z'));
  assert.equal(nextOccurrence('07:00', 'America/Santiago', now), Date.parse('2026-12-27T10:00:00Z'));
});

test('Santiago aplica hora de invierno sin depender del huso del VPS', () => {
  assert.equal(nextOccurrence('07:30', 'America/Santiago', Date.parse('2026-07-01T10:00:00Z')), Date.parse('2026-07-01T11:30:00Z'));
});

test('rechaza horas y zonas inválidas', () => {
  for (const time of ['24:00', '07:60', '7:30', 'hola', '']) {
    assert.throws(() => nextOccurrence(time, 'America/Santiago'));
  }
  assert.throws(() => nextOccurrence('07:30', 'zona-inválida'));
});

test('una alarma única se consume sin volver a ejecutarse tras reiniciar', () => {
  const now = Date.parse('2026-12-26T10:30:00Z');
  const alarm = { time: '07:30', zone: 'America/Santiago', nextAt: now, repeat: 'una' };
  const alarms = { server: alarm };
  assert.equal(consumeAlarm(alarms, 'server', now - 1), null);
  assert.equal(consumeAlarm(alarms, 'server', now), alarm);
  const restored = JSON.parse(JSON.stringify(alarms));
  assert.equal(consumeAlarm(restored, 'server', now + 86400000), null);
  assert.deepEqual(restored, {});
});

test('diarias y antiguas se conservan; las únicas vencidas se eliminan', () => {
  const now = Date.parse('2026-12-26T10:30:00Z');
  for (const repeat of ['diaria', undefined]) {
    const alarms = { server: { time: '07:30', zone: 'America/Santiago', nextAt: now, repeat } };
    consumeAlarm(alarms, 'server', now + 120000);
    assert.equal(alarms.server.nextAt, Date.parse('2026-12-27T10:30:00Z'));
  }
  const missed = { server: { time: '07:30', zone: 'America/Santiago', nextAt: now, repeat: 'una' } };
  assert.ok(consumeAlarm(missed, 'server', now + 86400000));
  assert.deepEqual(missed, {});
});

test('el audio adjunto se decodifica y se codifica a Opus sin FFmpeg', async () => {
  const pcm = await loadAlarmPcm();
  assert.ok(pcm.length > 0);
  assert.equal(pcm.length % 4, 0);
  assert.ok(pcm.some(byte => byte !== 0));
  const resource = createAudioResource(await alarmStream(3), { inputType: StreamType.Raw });
  let packets = 0;
  for await (const packet of resource.playStream) { assert.ok(packet.length > 0); packets++; }
  assert.equal(packets, 150);
});

test('repite exclusivamente el adjunto y corta exactamente a la duración elegida', async () => {
  const original = await loadAlarmPcm();
  for (const seconds of [1, 3]) {
    const chunks = [];
    for await (const chunk of await alarmStream(seconds)) chunks.push(chunk);
    const audio = Buffer.concat(chunks);
    assert.equal(audio.length, 48000 * 4 * seconds);
    for (let offset = 0; offset < audio.length; offset += original.length) {
      const length = Math.min(original.length, audio.length - offset);
      assert.deepEqual(audio.subarray(offset, offset + length), original.subarray(0, length));
    }
  }
  await assert.rejects(alarmStream(0));
  await assert.rejects(alarmStream(301));
});
