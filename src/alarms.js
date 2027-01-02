const { Readable } = require('node:stream');

function nextOccurrence(time, zone, now = Date.now()) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error('Usa una hora válida en formato HH:mm, por ejemplo 07:30.');
  let formatter;
  try {
    formatter = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  } catch {
    throw new Error('TIME_ZONE no es una zona horaria válida. Usa America/Santiago.');
  }
  // Recorrer minutos reales contempla cambios de horario y horas repetidas.
  for (let timestamp = Math.floor(now / 60000) * 60000 + 60000; timestamp <= now + 72 * 3600000; timestamp += 60000) {
    if (formatter.format(timestamp) === time) return timestamp;
  }
  throw new Error('No se encontró la próxima hora de alarma.');
}

function alarmStream() {
  // Efecto de alarma: pitidos de un único tono, PCM estéreo a 48 kHz.
  // No requiere archivos externos ni FFmpeg.
  function* frames() {
    for (let frame = 0; frame < 500; frame++) {
      const buffer = Buffer.alloc(960 * 4);
      for (let sample = 0; sample < 960; sample++) {
        const time = (frame * 960 + sample) / 48000;
        const phase = time % 0.6;
        const envelope = phase < 0.3 ? Math.min(1, phase / 0.01, (0.3 - phase) / 0.01) : 0;
        const value = Math.round(6000 * envelope * Math.sin(2 * Math.PI * 880 * time));
        buffer.writeInt16LE(value, sample * 4);
        buffer.writeInt16LE(value, sample * 4 + 2);
      }
      yield buffer;
    }
  }
  return Readable.from(frames());
}

module.exports = { nextOccurrence, alarmStream };
