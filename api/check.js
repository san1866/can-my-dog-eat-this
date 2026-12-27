import { askGemini } from '../lib/gemini.js';
import { decide } from '../lib/verdict.js';

const MAX_IMAGE_CHARS = 4_000_000; // Vercel rejects request bodies over 4.5 MB.
const MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

const MESSAGES = {
  no_key: [503, 'The photo checker isn\'t switched on yet. Whoever runs this site needs to add the GEMINI_API_KEY setting.'],
  bad_key: [503, 'The photo checker\'s key isn\'t working. Whoever runs this site needs to check the GEMINI_API_KEY setting.'],
  billing: [503, 'The photo checker\'s Google account is out of credit. Whoever runs this site needs to use a free-tier key. If you\'re worried, ask your vet.'],
  quota: [503, 'The free photo checks are used up for now. Wait a minute and try again. If you\'re worried, ask your vet.'],
  unavailable: [503, 'The photo checker didn\'t answer. Try again in a moment. If you\'re worried, ask your vet.'],
};

const reply = (status, data) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
const fail = (status, error, code, detail) => reply(status, { error, code, detail });

// Best effort only: each running copy of the function counts separately. It stops
// one visitor from using up the free quota by accident or with a simple script.
const LIMIT = 12;
const WINDOW_MS = 60_000;
const visits = new Map();
function tooMany(ip) {
  const now = Date.now();
  if (visits.size > 5000) visits.clear();
  const recent = (visits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  visits.set(ip, recent);
  return recent.length > LIMIT;
}

const text = (value, max) =>
  typeof value === 'string' ? value.replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, max) : '';

function readDog(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const weightKg = Number(raw.weightKg);
  const ageMonths = Math.round(Number(raw.ageMonths));
  if (!(weightKg >= 0.3 && weightKg <= 120) || !(ageMonths >= 1 && ageMonths <= 360)) return null;
  return {
    breed: text(raw.breed, 60),
    weightKg,
    ageMonths,
    allergies: (Array.isArray(raw.allergies) ? raw.allergies : []).map((a) => text(a, 40)).filter(Boolean).slice(0, 12),
  };
}

export function GET() {
  return reply(200, { ok: true, aiReady: Boolean(process.env.GEMINI_API_KEY?.trim()) });
}

export async function POST(request) {
  // Browsers won't let another website send JSON here, because this never grants
  // cross-site access. Comparing addresses instead can lock out real visitors.
  if (!/^application\/json\b/i.test(request.headers.get('content-type') ?? '')) return fail(415, 'That request couldn\'t be read. Try again.', 'bad_request');
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown';
  if (tooMany(ip)) return fail(429, 'That\'s a lot of checks at once. Wait a minute and try again.', 'rate');

  let body;
  try { body = await request.json(); } catch { return fail(400, 'That request couldn\'t be read. Try again.', 'bad_request'); }

  const note = text(body?.note, 200);
  let image = null;
  if (body?.image) {
    const { mime, data } = body.image;
    if (!MIME.has(mime) || typeof data !== 'string' || !/^[A-Za-z0-9+/]+=*$/.test(data)) return fail(400, 'That file isn\'t a photo I can read. Try a JPG or PNG.', 'bad_image');
    if (data.length > MAX_IMAGE_CHARS) return fail(413, 'That photo is too large. Try a smaller one.', 'too_large');
    image = { mime, data };
  }
  if (!image && !note) return fail(400, 'Add a photo or type the food\'s name first.', 'empty');

  const dog = readDog(body?.dog);
  if (body?.dog && !dog) return fail(400, 'Check your dog\'s age and weight, then try again.', 'bad_dog');

  try {
    return reply(200, decide({ ai: await askGemini({ image, note, dog }), dog, note, hasPhoto: Boolean(image) }));
  } catch (err) {
    // The AI is down, but the fixed list can still warn about a typed food.
    const warning = decide({ ai: null, dog, note });
    if (warning) return reply(200, warning);
    const [status, message] = MESSAGES[err.code] ?? MESSAGES.unavailable;
    if (!MESSAGES[err.code]) console.error('check failed:', err);
    return fail(status, message, err.code ?? 'unavailable', err.attempts?.join(' | '));
  }
}
