const BASE_URL = 'https://safebooru.donmai.us';

function imageFromPost(post) {
  if (!post || post.rating !== 'g' || post.is_deleted || post.is_banned ||
      !Number.isSafeInteger(post.id) || post.id < 1 ||
      !['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(post.file_ext)) return null;
  for (const candidate of [post.large_file_url, post.file_url]) {
    try {
      const url = new URL(candidate);
      if (url.protocol === 'https:' && url.hostname.endsWith('.donmai.us') &&
          !url.username && !url.password && /\.(jpe?g|png|gif|webp)$/i.test(url.pathname)) {
        return { id: post.id, imageUrl: url.href, postUrl: `${BASE_URL}/posts/${post.id}` };
      }
    } catch { /* Una URL ausente o inválida no es una imagen utilizable. */ }
  }
  return null;
}

function createSafebooru({ fetchImpl = fetch, now = Date.now } = {}) {
  let nextRequestAt = 0;
  let busy = false;
  return async function randomImage(topic = '') {
    if (!['', 'touhou'].includes(topic)) throw new Error('Categoría de imágenes no disponible.');
    if (busy || now() < nextRequestAt) throw new Error('Espera unos segundos antes de pedir otra imagen~ (｡･ω･｡)');
    busy = true;
    nextRequestAt = now() + 5000;
    try {
      const url = new URL('/posts.json', BASE_URL);
      url.searchParams.set('tags', topic === 'touhou' ? 'rating:g touhou random:20' : 'rating:g random:20');
      url.searchParams.set('limit', '20');
      url.searchParams.set('only', 'id,rating,file_ext,file_url,large_file_url,is_deleted,is_banned,tag_string_copyright');
      const response = await fetchImpl(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'MyuBot/1.0 (https://github.com/vx66/myubot)' },
        signal: AbortSignal.timeout(10000),
      });
      if (response.status === 429) {
        const retryAfter = Number(response.headers.get('retry-after'));
        nextRequestAt = now() + Math.max(60000, Math.min(3600000, Number.isFinite(retryAfter) ? retryAfter * 1000 : 60000));
        throw new Error('Safebooru pide una pausa. Prueba de nuevo en unos minutos~ ♡');
      }
      if (!response.ok) throw new Error('Safebooru no está disponible ahora. Inténtalo más tarde~ ♡');
      const posts = await response.json();
      if (!Array.isArray(posts)) throw new Error('Safebooru devolvió una respuesta inesperada. Inténtalo más tarde~ ♡');
      const candidates = topic === 'touhou'
        ? posts.filter(post => typeof post?.tag_string_copyright === 'string' && post.tag_string_copyright.split(/\s+/).includes('touhou'))
        : posts;
      const image = candidates.map(imageFromPost).find(Boolean);
      if (!image) throw new Error('No encontré una imagen General disponible. Prueba de nuevo en unos segundos~ ♡');
      return image;
    } catch (error) {
      if (['TimeoutError', 'AbortError'].includes(error.name) || error instanceof TypeError || error instanceof SyntaxError) {
        throw new Error('No pude obtener una imagen de Safebooru. Inténtalo más tarde~ (｡•́︿•̀｡)');
      }
      throw error;
    } finally { busy = false; }
  };
}

module.exports = { createSafebooru, imageFromPost };
