function parseAlarmText(content) {
  const match = content.trim().match(/^!alarma\s+(\S+)(?:\s+([\s\S]*))?$/i);
  if (!match) throw new Error('Usa **!alarma HH:mm mensaje**, por ejemplo **!alarma 07:30 Hora de levantarse ♡**.');
  const text = match[2]?.trim() || '';
  if (text.length > 1000) throw new Error('El mensaje de la alarma puede tener hasta 1000 caracteres.');
  return { time: match[1], text };
}

module.exports = { parseAlarmText };
