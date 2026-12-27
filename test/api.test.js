import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { GET, POST } from '../api/check.js';

const realFetch = globalThis.fetch;
const dog = { breed: 'Beagle', ageMonths: 24, weightKg: 8, allergies: [] };
const good = { photo_quality: 'clear', subject: 'plain_food', food_name: 'Carrot', confidence: 'high', ingredient_list_complete: false, ingredients: [{ name: 'carrot', source: 'seen' }], verdict: 'safe', reasons: ['Fine.'], amount: 'A slice.', signs: [] };
const gemini = (obj) => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }] });
let ip = 0;
const post = (body, headers = {}) => POST(new Request('http://x.test/api/check', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.0.0.${++ip}`, ...headers }, body: JSON.stringify(body) }));
const photo = { mime: 'image/jpeg', data: 'QUJD' };

beforeEach(() => { process.env.GEMINI_API_KEY = 'test-key'; console.error = () => {}; });
afterEach(() => { globalThis.fetch = realFetch; });

test('photo goes to Gemini with the key in a header, not the dog\'s name', async () => {
  let sent;
  globalThis.fetch = async (url, init) => { sent = { url, init }; return gemini(good); };
  const res = await post({ image: photo, dog: { ...dog, name: 'Secretname' } });
  assert.equal((await res.json()).verdict, 'safe');
  assert.ok(!sent.url.includes('test-key'));
  assert.equal(sent.init.headers['x-goog-api-key'], 'test-key');
  assert.ok(!sent.init.body.includes('Secretname'));
  assert.equal(JSON.parse(sent.init.body).contents[0].parts[0].inline_data.data, 'QUJD');
});

test('falls through to the next model when one is out of quota', async () => {
  let calls = 0;
  globalThis.fetch = async () => (++calls === 1 ? Response.json({ error: { message: 'quota' } }, { status: 429 }) : gemini(good));
  assert.equal((await post({ image: photo, dog })).status, 200);
  assert.equal(calls, 2);
});

test('quota, bad key, missing key and garbage each give a clear message', async () => {
  globalThis.fetch = async () => Response.json({ error: { message: 'x' } }, { status: 429 });
  assert.equal((await (await post({ image: photo, dog })).json()).code, 'quota');
  globalThis.fetch = async () => Response.json({ error: { message: 'API key not valid' } }, { status: 400 });
  assert.equal((await (await post({ image: photo, dog })).json()).code, 'bad_key');
  globalThis.fetch = async () => Response.json({ error: { message: 'prepayment credits are depleted' } }, { status: 402 });
  assert.equal((await (await post({ image: photo, dog })).json()).code, 'billing');
  globalThis.fetch = async () => Response.json({ candidates: [] });
  assert.equal((await (await post({ image: photo, dog })).json()).code, 'unavailable');
  delete process.env.GEMINI_API_KEY;
  assert.equal((await (await post({ image: photo, dog })).json()).code, 'no_key');
  assert.equal((await GET().json()).aiReady, false);
});

test('a typed toxic food still gets No when the AI is down', async () => {
  globalThis.fetch = async () => { throw new Error('down'); };
  const r = await (await post({ note: 'grapes', dog })).json();
  assert.equal(r.verdict, 'no');
  assert.equal(r.listOnly, true);
});

test('bad input is refused', async () => {
  assert.equal((await post({ dog })).status, 400);
  assert.equal((await post({ image: { mime: 'text/html', data: 'QUJD' }, dog })).status, 400);
  assert.equal((await post({ note: 'rice', dog: { ...dog, weightKg: 0 } })).status, 400);
  assert.equal((await post({ note: 'rice', dog }, { 'content-type': 'text/plain' })).status, 415);
});

test('one visitor is slowed down after 12 checks a minute', async () => {
  globalThis.fetch = async () => gemini(good);
  let last;
  for (let i = 0; i < 13; i++) last = await post({ note: 'rice', dog }, { 'x-forwarded-for': '9.9.9.9' });
  assert.equal(last.status, 429);
});

test('visitors are never blocked because of the address they came in on', async () => {
  globalThis.fetch = async () => gemini(good);
  for (const headers of [
    { origin: 'https://my-app.vercel.app', host: 'my-app-git-main-me.vercel.app' },
    { origin: 'https://my-app.vercel.app', 'x-forwarded-host': 'internal.vercel.app', host: 'my-app.vercel.app' },
    { origin: 'null', host: 'my-app.vercel.app' },
    { host: 'my-app.vercel.app' },
  ]) {
    const res = await post({ image: photo, dog }, headers);
    assert.equal(res.status, 200, JSON.stringify(headers));
    assert.equal(res.headers.get('access-control-allow-origin'), null);
  }
});

test('a refused schema is asked again in plain JSON', async () => {
  const bodies = [];
  globalThis.fetch = async (url, init) => {
    bodies.push(JSON.parse(init.body));
    return bodies.length === 1 ? Response.json({ error: { message: 'schema has too many states', status: 'INVALID_ARGUMENT' } }, { status: 400 })
      : Response.json({ candidates: [{ content: { parts: [{ text: '```json\n' + JSON.stringify({ ...good, ingredients: ['raisins'] }) + '\n```' }] } }] });
  };
  const r = await (await post({ image: photo, dog })).json();
  assert.equal(r.verdict, 'no');
  assert.ok(bodies[0].generationConfig.responseFormat && !bodies[1].generationConfig.responseFormat);
});

test('failures say what went wrong at each model, without the key', async () => {
  process.env.GEMINI_API_KEY = 'AIzaSyA-very-long-secret-looking-key-123';
  globalThis.fetch = async () => Response.json({ error: { message: 'busy AIzaSyA-very-long-secret-looking-key-123 project 123456789', status: 'UNAVAILABLE' } }, { status: 503 });
  const r = await (await post({ image: photo, dog })).json();
  assert.match(r.detail, /gemini-3.5-flash-lite: 503 UNAVAILABLE.*\|.*gemini-3.1-flash-lite: 503/);
  assert.ok(!r.detail.includes('AIza') && !r.detail.includes('123456789'));
});

test('an answer with fields missing can never be safe', async () => {
  globalThis.fetch = async () => gemini({ food_name: 'Rice', verdict: 'safe', ingredients: [] });
  assert.equal((await (await post({ image: photo, dog })).json()).verdict, 'unsure');
});
