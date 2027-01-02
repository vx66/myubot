const { validateDuration } = require('./alarms');

function parseDuration(value) {
  const match = /^(\d+)(s|m)?$/i.exec(value);
  if (!match) throw new Error('Usa una duración como **30s** o **2m** (máximo 5 minutos).');
  const seconds = Number(match[1]) * (match[2]?.toLowerCase() === 'm' ? 60 : 1);
  validateDuration(seconds);
  return seconds;
}

function parseAlarmText(content) {
  const match = content.trim().match(/^!alarma\s+(\S+)(?:\s+([\s\S]*))?$/i);
  if (!match) throw new Error('Usa **!alarma HH:mm mensaje**, por ejemplo **!alarma 07:30 Hora de levantarse ♡**.');
  let text = match[2]?.trim() || '';
  let duration = 10;
  let repeat = 'diaria';
  const seen = new Set();
  // Las opciones se colocan antes del mensaje. El resto se conserva literalmente.
  while (text.startsWith('--')) {
    const option = /^(--\S+)\s+(\S+)(?:\s+([\s\S]*))?$/.exec(text);
    if (!option) throw new Error('Falta el valor de una opción. Ejemplo: **--duracion 30s --repetir una**.');
    const key = option[1].toLowerCase();
    if (key === '--sonido') throw new Error('Ahora hay un único audio de alarma. Quita **--sonido**; puedes usar **--duracion** y **--repetir**.');
    if (!['--duracion', '--repetir'].includes(key) || seen.has(key)) throw new Error('Opciones válidas: **--duracion** y **--repetir**, una vez cada una, antes del mensaje.');
    seen.add(key);
    if (key === '--duracion') duration = parseDuration(option[2]);
    else {
      repeat = option[2].toLowerCase();
      if (!['una', 'diaria'].includes(repeat)) throw new Error('Usa **--repetir una** para una sola vez o **--repetir diaria** para todos los días.');
    }
    text = option[3]?.trim() || '';
  }
  validateDuration(duration);
  if (text.length > 1000) throw new Error('El mensaje de la alarma puede tener hasta 1000 caracteres.');
  return { time: match[1], text, duration, repeat };
}

module.exports = { parseAlarmText, parseDuration };
