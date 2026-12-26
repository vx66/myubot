const { test } = require('node:test');
const assert = require('node:assert/strict');
const { formatDuration } = require('../src/time');

test('formatea sesiones que superan un día y descarta milisegundos', () => {
  assert.equal(formatDuration(90061999), '1 día, 1 hora, 1 minuto y 1 segundo');
  assert.equal(formatDuration(0), '0 días, 0 horas, 0 minutos y 0 segundos');
});
