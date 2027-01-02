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

const ALARM_SOUNDS = Object.freeze({
  nya: 'Maullidito electrónico kawaii (sin voz humana)',
  magia: 'Destello mágico de transformación, estilo anime',
  laser: 'Disparo láser de ciencia ficción',
  arcade: 'Efecto de energía y vibración de videojuego retro',
  digital: 'Pitidos de la alarma original',
});

function consumeAlarm(alarms, guildId, now) {
  const alarm = alarms[guildId];
  if (!alarm || alarm.nextAt > now) return null;
  if ((alarm.repeat ?? 'diaria') === 'diaria') {
    alarms[guildId] = { ...alarm, nextAt: nextOccurrence(alarm.time, alarm.zone, now) };
  } else {
    delete alarms[guildId];
  }
  return alarm;
}

function validateSound(sound, duration) {
  if (!Object.hasOwn(ALARM_SOUNDS, sound)) throw new Error('Sonido desconocido. Usa **!alarma sonidos** para ver las opciones.');
  if (!Number.isInteger(duration) || duration < 1 || duration > 300) throw new Error('La duración debe estar entre 1 y 300 segundos (5 minutos).');
}

function alarmStream(sound = 'nya', duration = 10) {
  validateSound(sound, duration);
  // Efectos sintetizados no musicales, PCM estéreo a 48 kHz.
  // La generación por bloques permite detener incluso alarmas largas sin precargarlas.
  function* frames() {
    for (let frame = 0; frame < duration * 50; frame++) {
      const buffer = Buffer.alloc(960 * 4);
      for (let sample = 0; sample < 960; sample++) {
        const time = (frame * 960 + sample) / 48000;
        let signal;
        if (sound === 'digital') {
          const phase = time % 0.6;
          const envelope = phase < 0.3 ? Math.min(1, phase / 0.01, (0.3 - phase) / 0.01) : 0;
          signal = 0.18 * envelope * Math.sin(2 * Math.PI * 880 * time);
        } else if (sound === 'nya') {
          const phase = time % 1.2;
          const envelope = phase < 0.65 ? Math.sin(Math.PI * phase / 0.65) ** 2 : 0;
          const carrier = 2 * Math.PI * (510 * phase + 27 * Math.sin(6 * phase));
          signal = 0.19 * envelope * (Math.sin(carrier) + 0.35 * Math.sin(2 * carrier) + 0.16 * Math.sin(3 * carrier)) / 1.51;
        } else if (sound === 'magia') {
          const phase = time % 1.5;
          const envelope = Math.min(1, phase / 0.03) * Math.exp(-phase * 3.5);
          const sweep = 2 * Math.PI * (950 * phase + 650 * phase * phase);
          signal = 0.16 * envelope * Math.sin(sweep + 2.5 * Math.sin(2 * Math.PI * 113 * phase)) * (0.7 + 0.3 * Math.cos(2 * Math.PI * 17 * phase));
        } else if (sound === 'laser') {
          const phase = time % 0.8;
          const envelope = Math.min(1, phase / 0.008) * Math.exp(-phase * 8);
          signal = 0.18 * envelope * Math.sin(2 * Math.PI * (180 * phase + 1500 * 0.09 * (1 - Math.exp(-phase / 0.09))));
        } else if (sound === 'arcade') {
          const phase = time % 1.1;
          const envelope = Math.min(1, phase / 0.01) * Math.exp(-phase * 5);
          const carrier = 2 * Math.PI * (220 * phase + 480 * phase * phase);
          signal = 0.16 * envelope * Math.tanh(2.5 * Math.sin(carrier + 1.8 * Math.sin(2 * Math.PI * 37 * phase)));
        }
        const fade = Math.min(1, (duration - time) / 0.03);
        const value = Math.round(32767 * signal * fade);
        buffer.writeInt16LE(value, sample * 4);
        buffer.writeInt16LE(value, sample * 4 + 2);
      }
      yield buffer;
    }
  }
  return Readable.from(frames());
}

module.exports = { nextOccurrence, alarmStream, ALARM_SOUNDS, validateSound, consumeAlarm };
