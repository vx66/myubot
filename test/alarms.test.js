const { test } = require('node:test');
const assert = require('node:assert/strict');
const { nextOccurrence, alarmStream } = require('../src/alarms');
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

test('el sonido PCM se puede codificar a Opus sin FFmpeg', async () => {
  const resource = createAudioResource(alarmStream(), { inputType: StreamType.Raw });
  let packets = 0;
  for await (const packet of resource.playStream) {
    assert.ok(packet.length > 0);
    packets++;
  }
  assert.equal(packets, 500);
});
