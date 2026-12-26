function formatDuration(milliseconds) {
  let seconds = Math.max(0, Math.floor(milliseconds / 1000));
  const days = Math.floor(seconds / 86400);
  seconds %= 86400;
  const hours = Math.floor(seconds / 3600);
  seconds %= 3600;
  const minutes = Math.floor(seconds / 60);
  const unit = (value, name) => `${value} ${name}${value === 1 ? '' : 's'}`;
  return `${unit(days, 'día')}, ${unit(hours, 'hora')}, ${unit(minutes, 'minuto')} y ${unit(seconds % 60, 'segundo')}`;
}

module.exports = { formatDuration };
