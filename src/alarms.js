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

function validateDuration(duration) {
  if (!Number.isInteger(duration) || duration < 1 || duration > 300) throw new Error('La duración debe estar entre 1 y 300 segundos (5 minutos).');
}

module.exports = { nextOccurrence, validateDuration, consumeAlarm };
