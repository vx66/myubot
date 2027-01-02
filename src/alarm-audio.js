const fs = require('node:fs/promises');
const path = require('node:path');
const { Readable } = require('node:stream');
const prism = require('prism-media');
const OpusScript = require('opusscript');
const { validateDuration } = require('./alarms');

const ALARM_FILE = path.join(__dirname, '..', 'assets', 'alarm.ogg');
let decoded;

async function loadAlarmPcm() {
  if (!decoded) {
    decoded = decodeAlarm().catch(error => { decoded = undefined; throw error; });
  }
  return decoded;
}

async function decodeAlarm() {
  const ogg = await fs.readFile(ALARM_FILE);
  let offset = 0;
  let finalSamples = 0;
  // La posición final OGG permite descartar el relleno del último paquete.
  while (offset < ogg.length) {
    if (offset + 27 > ogg.length || ogg.toString('ascii', offset, offset + 4) !== 'OggS') throw new Error('El archivo de alarma OGG está dañado.');
    const count = ogg[offset + 26];
    if (offset + 27 + count > ogg.length) throw new Error('Cabecera OGG incompleta.');
    const granule = ogg.readBigUInt64LE(offset + 6);
    if (granule !== 0xffffffffffffffffn) finalSamples = Number(granule);
    let size = 0;
    for (let segment = 0; segment < count; segment++) size += ogg[offset + 27 + segment];
    offset += 27 + count + size;
  }
  if (offset !== ogg.length) throw new Error('Datos OGG incompletos.');
  const head = ogg.indexOf(Buffer.from('OpusHead'));
  if (head < 0 || head + 19 > ogg.length) throw new Error('La alarma debe ser OGG Opus.');
  const skip = ogg.readUInt16LE(head + 10);
  const decoder = new OpusScript(48000, 2, OpusScript.Application.AUDIO);
  const stream = Readable.from([ogg]).pipe(new prism.opus.OggDemuxer());
  const chunks = [];
  try {
    for await (const packet of stream) chunks.push(Buffer.from(decoder.decode(packet)));
  } finally { decoder.delete(); }
  const pcm = Buffer.concat(chunks);
  const end = Math.min(pcm.length, finalSamples * 4);
  if (!Number.isSafeInteger(end) || end <= skip * 4) throw new Error('El archivo de alarma no contiene audio válido.');
  return pcm.subarray(skip * 4, end);
}

async function alarmStream(duration = 10) {
  validateDuration(duration);
  const pcm = await loadAlarmPcm();
  function* frames() {
    let offset = 0;
    for (let frame = 0; frame < duration * 50; frame++) {
      const buffer = Buffer.alloc(960 * 4);
      let written = 0;
      while (written < buffer.length) {
        const length = Math.min(buffer.length - written, pcm.length - offset);
        pcm.copy(buffer, written, offset, offset + length);
        written += length;
        offset = (offset + length) % pcm.length;
      }
      yield buffer;
    }
  }
  return Readable.from(frames());
}

module.exports = { alarmStream, loadAlarmPcm, ALARM_FILE };
