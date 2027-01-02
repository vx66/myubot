const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseAlarmText, parseDuration } = require('../src/alarm-text');

test('conserva mayúsculas, emojis y saltos del mensaje; el texto es opcional', () => {
  assert.deepEqual(parseAlarmText('!alarma 07:30 Hora de levantarse ♡\n¡Vamos!'), { time: '07:30', text: 'Hora de levantarse ♡\n¡Vamos!', sound: 'nya', duration: 10, repeat: 'diaria' });
  assert.deepEqual(parseAlarmText('!alarma 07:30'), { time: '07:30', text: '', sound: 'nya', duration: 10, repeat: 'diaria' });
  assert.throws(() => parseAlarmText(`!alarma 07:30 ${'x'.repeat(1001)}`));
});

test('lee sonido y duración en cualquier orden y conserva opciones dentro del mensaje', () => {
  assert.deepEqual(parseAlarmText('!alarma 07:30 --sonido MAGIA --duracion 2m ¡Vamos! --sonido nya'),
    { time: '07:30', sound: 'magia', duration: 120, text: '¡Vamos! --sonido nya', repeat: 'diaria' });
  assert.deepEqual(parseAlarmText('!alarma 07:30 --duracion 30s --sonido laser'),
    { time: '07:30', sound: 'laser', duration: 30, text: '', repeat: 'diaria' });
});

test('rechaza sonidos, duraciones y opciones inválidos sin crear una alarma', () => {
  for (const options of ['--sonido desconocido', '--sonido toString', '--duracion 0s', '--duracion 301s', '--duracion 1.5m', '--duracion -1', '--sonido', '--otro valor', '--sonido nya --sonido magia']) {
    assert.throws(() => parseAlarmText(`!alarma 07:30 ${options}`));
  }
  assert.equal(parseDuration('5m'), 300);
  assert.equal(parseDuration('1s'), 1);
});

test('permite elegir una sola vez o diaria y rechaza repeticiones ambiguas', () => {
  assert.equal(parseAlarmText('!alarma 07:30 --repetir una Solo hoy').repeat, 'una');
  assert.equal(parseAlarmText('!alarma 07:30 --repetir DIARIA --duracion 2m Cada día').repeat, 'diaria');
  assert.throws(() => parseAlarmText('!alarma 07:30 --repetir semanal'));
  assert.throws(() => parseAlarmText('!alarma 07:30 --repetir una --repetir diaria'));
});
