const { test } = require('node:test');
const assert = require('node:assert/strict');
const { nextOccurrence, alarmStream, ALARM_SOUNDS, consumeAlarm } = require('../src/alarms');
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

test('el sonido PCM se puede codificar a Opus sin FFmpeg', async () => {
  const resource = createAudioResource(alarmStream(), { inputType: StreamType.Raw });
  let packets = 0;
  for await (const packet of resource.playStream) {
    assert.ok(packet.length > 0);
    packets++;
  }
  assert.equal(packets, 500);
});

test('cada efecto tiene audio distinto y dura exactamente lo seleccionado', async () => {
  const fingerprints = new Set();
  const { createHash } = require('node:crypto');
  for (const sound of Object.keys(ALARM_SOUNDS)) {
    const chunks = [];
    for await (const chunk of alarmStream(sound, 2)) chunks.push(chunk);
    const pcm = Buffer.concat(chunks);
    assert.equal(pcm.length, 48000 * 4 * 2);
    let peak = 0;
    for (let i = 0; i < pcm.length; i += 4) {
      const left = pcm.readInt16LE(i);
      assert.equal(left, pcm.readInt16LE(i + 2));
      peak = Math.max(peak, Math.abs(left));
    }
    assert.ok(peak > 1000 && peak < 10000, `${sound}: volumen sin saturación`);
    fingerprints.add(createHash('sha256').update(pcm).digest('hex'));
    const resource = createAudioResource(alarmStream(sound, 1), { inputType: StreamType.Raw });
    let packets = 0;
    for await (const packet of resource.playStream) { assert.ok(packet.length); packets++; }
    assert.equal(packets, 50);
  }
  assert.equal(fingerprints.size, Object.keys(ALARM_SOUNDS).length);
  assert.throws(() => alarmStream('desconocido', 10));
  assert.throws(() => alarmStream('nya', 301));
});
