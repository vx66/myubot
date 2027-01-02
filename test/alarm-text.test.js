const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseAlarmText } = require('../src/alarm-text');

test('conserva mayúsculas, emojis y saltos del mensaje; el texto es opcional', () => {
  assert.deepEqual(parseAlarmText('!alarma 07:30 Hora de levantarse ♡\n¡Vamos!'), { time: '07:30', text: 'Hora de levantarse ♡\n¡Vamos!' });
  assert.deepEqual(parseAlarmText('!alarma 07:30'), { time: '07:30', text: '' });
  assert.throws(() => parseAlarmText(`!alarma 07:30 ${'x'.repeat(1001)}`));
});
