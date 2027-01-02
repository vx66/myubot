const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseAlarmText, parseDuration } = require('../src/alarm-text');

test('conserva mayúsculas, emojis y saltos del mensaje; el texto es opcional', () => {
  assert.deepEqual(parseAlarmText('!alarma 07:30 Hora de levantarse ♡\n¡Vamos!'), { time: '07:30', text: 'Hora de levantarse ♡\n¡Vamos!', duration: 10, repeat: 'diaria' });
  assert.deepEqual(parseAlarmText('!alarma 07:30'), { time: '07:30', text: '', duration: 10, repeat: 'diaria' });
  assert.throws(() => parseAlarmText(`!alarma 07:30 ${'x'.repeat(1001)}`));
});

test('lee repetición y duración en cualquier orden y conserva el mensaje', () => {
  assert.deepEqual(parseAlarmText('!alarma 07:30 --repetir UNA --duracion 2m ¡Vamos! --sonido nya'),
    { time: '07:30', duration: 120, text: '¡Vamos! --sonido nya', repeat: 'una' });
  assert.deepEqual(parseAlarmText('!alarma 07:30 --duracion 30s --repetir diaria'),
    { time: '07:30', duration: 30, text: '', repeat: 'diaria' });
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
