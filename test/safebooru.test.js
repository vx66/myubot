const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createSafebooru, imageFromPost } = require('../src/safebooru');

const post = { id: 123, rating: 'g', file_ext: 'png', file_url: 'https://cdn.donmai.us/original/test.png', is_deleted: false, is_banned: false };
const response = posts => ({ ok: true, status: 200, json: async () => posts });

test('elige solo imágenes General y conserva enlace al post original', () => {
  assert.deepEqual(imageFromPost(post), { id: 123, imageUrl: post.file_url, postUrl: 'https://safebooru.donmai.us/posts/123' });
  for (const changes of [{ rating: 'e' }, { rating: 's' }, { is_deleted: true }, { is_banned: true }, { file_ext: 'mp4' }, { id: -1 }, { file_url: 'https://example.com/test.png' }, { file_url: 'http://cdn.donmai.us/test.png' }]) {
    assert.equal(imageFromPost({ ...post, ...changes }), null);
  }
  assert.equal(imageFromPost({ ...post, large_file_url: 'https://cdn.donmai.us/sample/test.jpg' }).imageUrl, 'https://cdn.donmai.us/sample/test.jpg');
});

test('consulta Safebooru con filtros fijos, identificación y tiempo límite', async () => {
  const randomImage = createSafebooru({ fetchImpl: async (url, options) => {
    assert.equal(url.origin, 'https://safebooru.donmai.us');
    assert.equal(url.searchParams.get('tags'), 'rating:g random:20');
    assert.match(options.headers['User-Agent'], /MyuBot/);
    assert.ok(options.signal instanceof AbortSignal);
    return response([{ ...post, rating: 'e' }, post]);
  } });
  assert.equal((await randomImage()).id, 123);
});

test('Touhou exige tanto su etiqueta como clasificación General', async () => {
  const randomImage = createSafebooru({ fetchImpl: async url => {
    assert.equal(url.searchParams.get('tags'), 'rating:g touhou random:20');
    assert.ok(url.searchParams.get('only').includes('tag_string_copyright'));
    return response([
      { ...post, id: 1, tag_string_copyright: 'other_series' },
      { ...post, id: 2, tag_string_copyright: 'touhou', rating: 'e' },
      { ...post, id: 3, tag_string_copyright: 'touhou other_series' },
    ]);
  } });
  assert.equal((await randomImage('touhou')).id, 3);
  await assert.rejects(createSafebooru({ fetchImpl: async () => response([post]) })('touhou'), /No encontré/);
});

test('Touhou y las imágenes generales comparten límite de peticiones', async () => {
  const randomImage = createSafebooru({ fetchImpl: async () => response([{ ...post, tag_string_copyright: 'touhou' }]) });
  await randomImage('touhou');
  await assert.rejects(randomImage(), /Espera/);
});

test('limita peticiones simultáneas y espera cinco segundos antes de volver a consultar', async () => {
  let currentTime = 100;
  let complete;
  let calls = 0;
  const randomImage = createSafebooru({ now: () => currentTime, fetchImpl: async () => {
    calls++;
    return new Promise(resolve => { complete = () => resolve(response([post])); });
  } });
  const first = randomImage();
  await assert.rejects(randomImage(), /Espera/);
  complete();
  await first;
  await assert.rejects(randomImage(), /Espera/);
  currentTime += 5000;
  const next = randomImage();
  complete();
  await next;
  assert.equal(calls, 2);
});

test('maneja fallos del sitio, respuestas vacías, timeout y límites 429', async () => {
  for (const fetchImpl of [
    async () => ({ ok: false, status: 503 }),
    async () => response([]),
    async () => response({ error: 'invalid' }),
    async () => { throw new DOMException('timeout', 'TimeoutError'); },
    async () => { throw new TypeError('network'); },
  ]) await assert.rejects(createSafebooru({ fetchImpl })());
  let currentTime = 100;
  let calls = 0;
  const randomImage = createSafebooru({ now: () => currentTime, fetchImpl: async () => {
    calls++;
    return { ok: false, status: 429, headers: new Headers({ 'retry-after': '120' }) };
  } });
  await assert.rejects(randomImage(), /pausa/);
  currentTime += 60000;
  await assert.rejects(randomImage(), /Espera/);
  assert.equal(calls, 1);
});
