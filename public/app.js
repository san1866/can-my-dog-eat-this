import { getDog, saveDog, getTasks, saveTasks, saveDone, getDraft, saveDraft, clearDraft } from './store.js';
import { vetNote } from './vet-note.js';

const main = document.getElementById('main');

/** Builds an element. Strings always become text, never HTML. */
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

const FOOD = {
  safe: 'M42 66c0-34 28-50 78-50s78 16 78 50z',
  caution: 'M58 66c4-16 26-24 62-24s58 8 62 24z',
  no: '', unsure: 'M58 66c4-16 26-24 62-24s58 8 62 24z', wait: 'M42 66c0-34 28-50 78-50s78 16 78 50z',
};
const MARK = {
  safe: '<path class="mark" d="m102 96 13 13 25-26"/>',
  caution: '<path class="mark" d="M120 82v16"/><circle class="dot" cx="120" cy="112" r="4.500"/>',
  no: '<path class="mark" d="m108 84 24 24m0-24-24 24"/>',
  unsure: '<path class="mark" d="M110 88c1-12 21-11 20 1-1 7-10 7-10 14"/><circle class="dot" cx="120" cy="114" r="4.500"/>',
  wait: '',
};
function bowl(kind) {
  const wrap = document.createElement('template');
  wrap.innerHTML = `<svg class="bowl" viewBox="0 0 240 136" aria-hidden="true"><path class="food" d="${FOOD[kind]}"/><path class="dish" d="M34 72h172l22 54a6 6 0 0 1-6 8H18a6 6 0 0 1-6-8z"/><rect class="rim" x="24" y="62" width="192" height="16" rx="8"/>${MARK[kind]}</svg>`;
  return wrap.content.firstChild;
}

function show(...nodes) {
  main.replaceChildren(...nodes);
  window.scrollTo(0, 0);
}
function focusHeading() {
  const heading = main.querySelector('h1');
  if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
}

/* ---------- Check ---------- */

let result = null;   // { photoUrl, image, note, data }
let request = 0;     // ignores answers to checks the owner has moved on from

// Shrinking the photo keeps the upload small and drops location data.
async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    return { dataUrl, image: { mime: 'image/jpeg', data: dataUrl.split(',')[1] } };
  } finally { URL.revokeObjectURL(url); }
}

async function pickPhoto(file) {
  if (!file) return;
  const mine = ++request;
  let photo;
  try { photo = await shrink(file); } catch {
    if (mine === request) checkHome('I can\'t open that photo. Try a JPG or PNG, or take a new one.');
    return;
  }
  if (mine === request) runCheck({ photoUrl: photo.dataUrl, image: photo.image, note: '' });
}

async function runCheck({ photoUrl, image, note }) {
  const mine = ++request;
  const dog = getDog();
  result = null;
  show(h('section', { class: 'result' },
    h('div', { class: 'answer t-wait', role: 'status' }, bowl('wait'),
      h('h1', {}, 'Checking…'),
      h('p', {}, image ? `Reading the photo, then checking it for ${dog.name}.` : `Looking up “${note}” for ${dog.name}.`)),
    photoUrl && h('img', { class: 'photo', src: photoUrl, alt: 'Your photo' }),
    h('button', { class: 'btn', type: 'button', onclick: () => { request++; checkHome(); } }, 'Cancel')));
  focusHeading();

  let data, error, detail;
  try {
    const { name, ...facts } = dog; // the name is not needed, so it is not sent
    const res = await fetch('/api/check', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image, note, dog: facts }), signal: AbortSignal.timeout(65_000),
    });
    data = await res.json().catch(() => null);
    if (!res.ok || !data?.verdict) {
      error = data?.error || 'Something went wrong. Try again in a moment.';
      detail = data?.detail || `HTTP ${res.status}`;
    }
  } catch { error = navigator.onLine ? 'That took too long. Try again in a moment.' : 'You\'re offline. Connect to the internet and try again.'; }
  if (mine !== request) return;

  if (error) failed(error, { photoUrl, image, note }, detail);
  else { result = { photoUrl, image, note, data }; if (route() === 'check') { showResult(); focusHeading(); } }
}

function failed(message, input, detail) {
  if (route() !== 'check') return;
  show(h('section', { class: 'result' },
    h('div', { class: 'answer t-unsure', role: 'alert' }, bowl('unsure'), h('h1', {}, 'No answer yet'), h('p', {}, message)),
    h('p', {}, 'Until you know, don\'t feed it.'),
    h('button', { class: 'btn main', type: 'button', onclick: () => runCheck(input) }, 'Try again'),
    h('button', { class: 'btn', type: 'button', onclick: () => incidentPage() }, 'Already eaten it? Write a note for the vet'),
    h('button', { class: 'btn', type: 'button', onclick: () => checkHome() }, 'Check something else'),
    detail && h('details', { class: 'small muted' }, h('summary', {}, 'Technical details'), h('p', {}, detail))));
  focusHeading();
}

function filePicker(label, className, capture) {
  const input = h('input', { type: 'file', accept: 'image/*', capture: capture && 'environment', hidden: true, onchange: () => pickPhoto(input.files[0]) });
  return [input, h('button', { type: 'button', class: className, onclick: () => { input.value = ''; input.click(); } }, label)];
}

function nameForm(label, placeholder, button, submit) {
  const field = h('input', { type: 'text', name: 'note', maxlength: 200, placeholder, autocomplete: 'off', required: true });
  return h('form', { onsubmit: (e) => { e.preventDefault(); const v = field.value.trim(); if (v) submit(v); } },
    h('label', { class: 'field' }, h('span', {}, label), h('div', { class: 'or' }, field, h('button', { class: 'btn', type: 'submit' }, button))));
}

async function trySample() {
  const mine = ++request;
  try {
    const res = await fetch('/sample-label.jpg');
    if (!res.ok) throw new Error('missing');
    const blob = await res.blob();
    if (mine === request) pickPhoto(blob);
  } catch { if (mine === request) checkHome('The sample didn\'t load. Try again.'); }
}

function checkHome(error) {
  result = null;
  const dog = getDog();
  const draft = getDraft();
  show(h('section', { class: 'stack' },
    h('div', { class: 'tight' },
      h('h1', {}, `Can ${dog.name} eat this?`),
      h('p', { class: 'muted' }, 'Show me the food, or the ingredient list on the pack.')),
    error && h('p', { class: 'error', role: 'alert' }, error),
    h('div', { class: 'shoot' }, bowl('wait'),
      ...filePicker('Take a photo', 'btn main', true),
      ...filePicker('Choose a photo', 'btn', false),
      h('p', { class: 'small muted' }, 'Photos go to Google\'s Gemini to be read, and Google may use them to improve its products. Keep people and private details out of the picture. This app doesn\'t store them.')),
    nameForm('No photo? Type the food', 'e.g. boiled egg', 'Check', (note) => runCheck({ note })),
    draft ? h('div', { class: 'urgent calm' },
      h('h2', {}, 'You started a note for the vet'),
      h('button', { class: 'btn', type: 'button', onclick: () => incidentPage(draft) }, 'Continue the note'),
      h('button', { class: 'link', type: 'button', onclick: () => { clearDraft(); incidentPage(); } }, 'Start a new note'))
    : h('div', { class: 'urgent calm' },
      h('h2', {}, `Has ${dog.name} already eaten something?`),
      h('button', { class: 'btn', type: 'button', onclick: () => incidentPage() }, 'Write a note for the vet')),
    h('div', {},
      h('p', { class: 'muted' }, 'Nothing to hand?'),
      h('button', { class: 'link', type: 'button', onclick: trySample }, 'Try a sample cookie label')),
    h('p', { class: 'small muted' }, 'This is guidance, not a vet\'s advice. The AI can misread a photo, so check what it says it found.')));
}

const HEAD = {
  safe: ['Yes, as a treat', (food, dog) => `${food} is fine for ${dog} in a small amount.`],
  caution: ['Careful', (food, dog) => `Read this before giving ${dog} any ${lower(food)}.`],
  no: ['No', (food, dog) => `Don't give ${dog} ${lower(food)}.`],
  unsure: ['Not sure', (food, dog) => `Don't feed it to ${dog} yet. Ask your vet.`],
};
const lower = (s) => (/^[A-Z][^A-Z]*$/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);

const VET_MAP = 'https://www.google.com/maps/search/?api=1&query=emergency+vet+near+me';
const vetLink = () => h('a', { class: 'btn', href: VET_MAP, target: '_blank', rel: 'noopener' }, 'Find a vet near me');

function urgentPanel(verdict, dog) {
  if (verdict === 'safe') {
    return h('button', { class: 'link', type: 'button', onclick: () => incidentPage() }, `Worried about something ${dog.name} ate? Write a note for the vet`);
  }
  return h('section', { class: verdict === 'no' ? 'urgent' : 'urgent calm' },
    h('h2', {}, `Has ${dog.name} already eaten it?`),
    h('ul', {},
      h('li', {}, verdict === 'no' ? 'Call a vet now. Don\'t wait for symptoms.' : 'Call your vet and tell them what happened.'),
      h('li', {}, 'Don\'t make your dog vomit unless a vet tells you to.')),
    vetLink(),
    h('button', { class: 'btn', type: 'button', onclick: () => incidentPage() }, 'Write a note for the vet'));
}

/* ---------- Already eaten: the note for the vet ---------- */

const SYMPTOMS = ['Vomiting', 'Diarrhoea', 'Weak or wobbly', 'Shaking', 'Very sleepy', 'Restless', 'Drooling', 'Trouble breathing', 'Seizure', 'Collapse'];
const localInput = (d) => new Date(d - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

function incidentPage(resume) {
  const dog = getDog();
  const current = result ? { ...result.data, photo: Boolean(result.photoUrl) } : null;
  // Coming back to a note about the same food picks up where the owner left off.
  const saved = resume ?? getDraft();
  const draft = saved && (resume || saved.check?.food === current?.food) ? saved : null;
  const check = draft ? draft.check : current;
  const food = h('input', { type: 'text', maxlength: 120, autocomplete: 'off', placeholder: 'e.g. raisin cookies', value: draft ? draft.food : check && check.verdict !== 'unsure' ? check.food : '' });
  const amount = h('input', { type: 'text', maxlength: 120, autocomplete: 'off', placeholder: 'e.g. about 6 cookies', value: draft?.amount });
  const when = h('input', { type: 'datetime-local', max: localInput(new Date()), value: draft?.when });
  const none = h('input', { type: 'checkbox', checked: draft?.none });
  const boxes = SYMPTOMS.map((s) => h('input', { type: 'checkbox', value: s, checked: draft?.symptoms.includes(s) }));
  const other = h('input', { type: 'text', maxlength: 160, autocomplete: 'off', placeholder: 'Anything else you notice', value: draft?.other });
  const problem = h('p', { class: 'error', role: 'alert', hidden: true });
  const note = h('pre', { class: 'note', id: 'vet-note', tabindex: 0 });
  const whatsapp = h('a', { class: 'btn main', target: '_blank', rel: 'noopener' }, 'Send on WhatsApp');
  const status = h('p', { role: 'status', class: 'small' });

  const write = () => {
    const at = when.value ? new Date(when.value) : null;
    const future = at && at > new Date();
    problem.textContent = future ? 'That time hasn\'t happened yet. Check the date and time.' : '';
    problem.hidden = !future;
    const text = vetNote({
      dog, check, food: food.value.trim(), amount: amount.value.trim(), when: future ? null : at, noSymptoms: none.checked,
      symptoms: [...boxes.filter((b) => b.checked).map((b) => b.value), other.value.trim()].filter(Boolean),
    });
    note.textContent = text;
    whatsapp.href = `https://wa.me/?text=${encodeURIComponent(text)}`;
    status.textContent = '';
    return text;
  };
  const edited = () => {
    write();
    saveDraft({ check, food: food.value, amount: amount.value, when: when.value, none: none.checked, symptoms: boxes.filter((b) => b.checked).map((b) => b.value), other: other.value });
  };
  const copy = async () => {
    const text = write();
    try { await navigator.clipboard.writeText(text); status.textContent = 'Copied. Paste it into any message.'; } catch {
      getSelection().selectAllChildren(note);
      status.textContent = 'Couldn\'t copy it for you. The note is selected, so copy it from there.';
    }
  };
  const chip = (input, label) => h('label', { class: 'chip' }, input, h('span', {}, label));
  none.addEventListener('change', () => { if (none.checked) { boxes.forEach((b) => { b.checked = false; }); other.value = ''; } });
  for (const b of boxes) b.addEventListener('change', () => { if (b.checked) none.checked = false; });
  other.addEventListener('input', () => { if (other.value.trim()) none.checked = false; });

  show(h('section', { class: 'stack' },
    h('div', { class: 'urgent callnow' }, h('p', {}, h('strong', {}, 'Call a vet now.'), ' Don\'t wait for symptoms, and don\'t delay the call to finish this.'), vetLink()),
    h('div', { class: 'tight' },
      h('h1', {}, `What did ${dog.name} eat?`),
      h('p', { class: 'muted' }, 'Fill in what you know. Anything you leave empty is marked as not known.')),
    h('form', { class: 'stack', oninput: edited, onchange: edited, onsubmit: (e) => e.preventDefault() },
      h('label', { class: 'field' }, h('span', {}, 'What was it?'), food),
      h('label', { class: 'field' }, h('span', {}, 'How much?'), amount),
      h('div', { class: 'tight' },
        h('label', { class: 'field' }, h('span', {}, 'When? Your best guess'), when),
        h('button', { class: 'link', type: 'button', onclick: () => { when.max = when.value = localInput(new Date()); edited(); } }, 'It was just now'),
        problem),
      h('fieldset', {}, h('legend', {}, 'What do you see?'),
        h('div', { class: 'chips' }, chip(none, 'No symptoms so far'), boxes.map((b) => chip(b, b.value)))),
      h('label', { class: 'field' }, h('span', {}, 'Other symptoms'), other)),
    h('div', { class: 'tight' }, h('h2', {}, 'Your note'), note),
    h('div', { class: 'tight' }, whatsapp, h('button', { class: 'btn', type: 'button', onclick: copy }, 'Copy the note'), status,
      h('p', { class: 'small muted' }, 'The note stays on this device until you send it. Check it before you do.')),
    h('button', { class: 'link', type: 'button', onclick: () => { render(); focusHeading(); } }, check ? 'Back to the answer' : 'Back')));
  write();
  focusHeading();
}

function showResult() {
  const { data, photoUrl, image, note } = result;
  const dog = getDog();
  const [title, line] = HEAD[data.verdict];
  const likely = data.ingredients.some((i) => i.source === 'likely');
  const byAi = data.reasons.some((r) => r.kind === 'dog');
  show(h('section', { class: 'result' },
    h('div', { class: `answer t-${data.verdict}` }, bowl(data.verdict), h('h1', {}, title), h('p', {}, line(data.food, dog.name))),
    data.verdict === 'no' && urgentPanel('no', dog),
    h('div', { class: 'tight' },
      h('h2', {}, 'Why'),
      h('ul', { class: 'reasons' }, data.reasons.map((r) =>
        h('li', { class: r.kind === 'toxic' || r.kind === 'allergy' ? 'flag' : '' }, r.title && h('strong', {}, r.title), r.text,
          r.trigger && h('span', { class: 'basis' }, r.trigger.text),
          r.source && h('span', { class: 'basis' }, 'Fixed rule. Source: ', h('a', { href: r.source.url, target: '_blank', rel: 'noopener' }, r.source.name)),
          r.kind === 'allergy' && h('span', { class: 'basis' }, 'Fixed rule. Source: your dog\'s profile'),
          r.kind === 'dog' && h('span', { class: 'basis' }, 'The AI\'s judgement')))),
      byAi && h('p', { class: 'small muted' }, 'The AI\'s judgement has no source behind it. Your vet\'s word beats it.')),
    data.doubts.length > 0 && h('div', { class: 'tight' }, h('h2', {}, 'What I can\'t be sure of'),
      h('ul', { class: 'doubts' }, data.doubts.map((d) => h('li', {}, d)))),
    data.amount && h('div', { class: 'tight' },
      h('h2', {}, `How much for ${dog.name}`),
      h('p', {}, data.amount),
      data.treatKcal && h('p', { class: 'small muted' }, `At ${dog.weightKg} kg, keep all treats in a day under about ${data.treatKcal} calories. That is a tenth of a typical adult dog's needs.`)),
    data.signs.length > 0 && h('div', { class: 'tight' }, h('h2', {}, 'Signs to watch for'), h('ul', { class: 'found' }, data.signs.map((s) => h('li', {}, s)))),
    data.verdict !== 'no' && urgentPanel(data.verdict, dog),
    h('div', { class: 'tight' },
      h('h2', {}, data.listOnly ? 'What I checked' : 'What I saw'),
      photoUrl && h('img', { class: 'photo', src: photoUrl, alt: `Your photo, read as ${data.food}` }),
      h('p', {}, h('strong', {}, data.food)),
      data.listOnly && h('p', { class: 'muted' }, 'The AI didn\'t answer, so this comes only from the fixed list of foods known to harm dogs.'),
      data.ingredients.length > 0 && h('ul', { class: 'found' }, data.ingredients.map((i) => h('li', {}, i.source === 'likely' ? `${i.name}*` : i.name))),
      likely && h('p', { class: 'small muted' }, '* Usually in this food. I couldn\'t see it.')),
    nameForm('Did I get it wrong? Tell me what it is', 'e.g. plain oat biscuit', 'Recheck', (v) => runCheck({ photoUrl, image, note: v })),
    h('button', { class: 'btn main', type: 'button', onclick: () => { checkHome(); focusHeading(); } }, 'Check another food'),
    h('p', { class: 'small muted' }, 'The AI can\'t overrule a fixed rule. This is guidance, not a vet\'s advice.')));
}

/* ---------- My dog ---------- */

const BREEDS = ['Mixed breed', 'Indian Pariah (Indie)', 'Beagle', 'Boxer', 'Bulldog', 'Chihuahua', 'Cocker Spaniel', 'Dachshund', 'Dobermann', 'French Bulldog', 'German Shepherd', 'Golden Retriever', 'Great Dane', 'Indian Spitz', 'Labrador Retriever', 'Pomeranian', 'Poodle', 'Pug', 'Rottweiler', 'Shih Tzu', 'Siberian Husky', 'Yorkshire Terrier'];
const ALLERGIES = ['Chicken', 'Beef', 'Dairy', 'Wheat', 'Egg', 'Fish', 'Soy', 'Lamb'];
const BRUNO = { name: 'Bruno', breed: 'Beagle', ageMonths: 24, weightKg: 8, allergies: [] };

function dogPage() {
  const dog = getDog();
  const years = dog ? Math.floor(dog.ageMonths / 12) : '';
  const months = dog ? dog.ageMonths % 12 : '';
  const other = (dog?.allergies ?? []).filter((a) => !ALLERGIES.includes(a)).join(', ');
  const status = h('p', { role: 'alert', class: 'error', hidden: true });

  const form = h('form', { class: 'stack', novalidate: true, onsubmit: (e) => {
    e.preventDefault();
    const f = new FormData(form);
    const name = f.get('name').trim();
    const ageMonths = Math.round(Number(f.get('years') || 0) * 12 + Number(f.get('months') || 0));
    const weightKg = Number(f.get('weight'));
    const problem = !name ? ['name', 'Add your dog\'s name.']
      : !(ageMonths >= 1 && ageMonths <= 360) ? ['years', 'Add your dog\'s age, up to 30 years. A guess is fine.']
      : !(weightKg >= 0.3 && weightKg <= 120) ? ['weight', 'Add your dog\'s weight, between 0.3 and 120 kg.'] : null;
    if (problem) {
      status.textContent = problem[1]; status.hidden = false;
      form.elements[problem[0]].focus();
      return;
    }
    const typed = f.get('other').split(',').map((s) => s.trim()).filter(Boolean);
    const known = f.getAll('allergy');
    finish({
      name, breed: f.get('breed').trim(), ageMonths, weightKg,
      allergies: [...known, ...typed.filter((t) => !known.some((k) => k.toLowerCase() === t.toLowerCase()))].slice(0, 12),
    });
  } },
    h('label', { class: 'field' }, h('span', {}, 'Name'), h('input', { type: 'text', name: 'name', maxlength: 30, autocomplete: 'off', value: dog?.name })),
    h('label', { class: 'field' }, h('span', {}, 'Breed'),
      h('input', { type: 'text', name: 'breed', maxlength: 60, list: 'breeds', autocomplete: 'off', placeholder: 'Mixed or not sure is fine', value: dog?.breed }),
      h('datalist', { id: 'breeds' }, BREEDS.map((b) => h('option', { value: b })))),
    h('fieldset', {}, h('legend', {}, 'Age'), h('div', { class: 'two' },
      h('label', { class: 'field' }, h('span', { class: 'small muted' }, 'Years'), h('input', { type: 'number', name: 'years', min: 0, max: 30, inputmode: 'numeric', value: years })),
      h('label', { class: 'field' }, h('span', { class: 'small muted' }, 'Months'), h('input', { type: 'number', name: 'months', min: 0, max: 11, inputmode: 'numeric', value: months })))),
    h('label', { class: 'field' }, h('span', {}, 'Weight in kg'), h('input', { type: 'number', name: 'weight', min: 0.3, max: 120, step: 0.1, inputmode: 'decimal', value: dog?.weightKg })),
    h('fieldset', {}, h('legend', {}, 'Allergies'), h('div', { class: 'chips' }, ALLERGIES.map((a) =>
      h('label', { class: 'chip' }, h('input', { type: 'checkbox', name: 'allergy', value: a, checked: dog?.allergies.includes(a) }), h('span', {}, a))))),
    h('label', { class: 'field' }, h('span', {}, 'Other allergies'), h('input', { type: 'text', name: 'other', maxlength: 200, autocomplete: 'off', placeholder: 'e.g. rice, duck', value: other })),
    status,
    h('button', { class: 'btn main', type: 'submit' }, dog ? 'Save changes' : 'Save my dog'));

  function finish(next) {
    if (!saveDog(next)) {
      status.textContent = 'This browser won\'t let the app save. Turn off private browsing and try again.';
      status.hidden = false;
      return;
    }
    result = null;
    request++; // drop any check still running for the old details
    history.pushState(null, '', '#check'); // pushState fires no hashchange, so draw it here
    render();
    focusHeading();
  }

  show(h('section', { class: 'stack' },
    h('div', { class: 'tight' },
      h('h1', {}, dog ? dog.name : 'Who are we feeding?'),
      h('p', { class: 'muted' }, dog ? 'Each answer is worked out from these details.' : 'The right answer depends on the dog. A square of cheese means more to a 3 kg pup than a 30 kg Labrador.')),
    !dog && h('button', { class: 'btn', type: 'button', onclick: () => finish(BRUNO) }, 'Just looking? Use Bruno, a sample beagle'),
    form,
    h('p', { class: 'small muted' }, 'Saved only on this phone or computer. Checks send the other details, but never the name. A vet note includes the name, and only you can send it.')));
}

/* ---------- Today ---------- */

function todayPage(focusId) {
  const dog = getDog();
  const { tasks, done } = getTasks(dog);
  const doneNow = tasks.filter((t) => done.includes(t));
  const share = tasks.length ? doneNow.length / tasks.length : 0;
  const meter = document.createElement('template');
  meter.innerHTML = `<div class="meter" aria-hidden="true"><svg viewBox="0 0 100 14" preserveAspectRatio="none"><rect width="${share * 100}" height="14"/></svg></div>`;
  const add = h('input', { type: 'text', id: 'new-task', maxlength: 60, autocomplete: 'off', placeholder: 'e.g. Tick tablet check', required: true });

  const scroll = window.scrollY;
  show(h('section', { class: 'stack' },
    h('div', { class: 'tight' },
      h('h1', {}, dog ? `${dog.name}'s day` : 'Today'),
      h('p', { class: 'muted', role: 'status' }, tasks.length && share === 1 ? 'All done for today.' : `${doneNow.length} of ${tasks.length} done. Ticks clear at midnight.`)),
    meter.content.firstChild,
    tasks.length > 0 && h('ul', { class: 'tasks' }, tasks.map((task, i) => h('li', {},
      h('label', {}, h('input', { type: 'checkbox', id: `t${i}`, checked: done.includes(task), onchange: (e) => {
        saveDone(e.target.checked ? [...doneNow, task] : doneNow.filter((t) => t !== task));
        todayPage(`t${i}`);
      } }), h('span', {}, task)),
      h('button', { class: 'remove', type: 'button', 'aria-label': `Remove ${task}`, onclick: () => { saveTasks(tasks.filter((t) => t !== task)); todayPage('new-task'); } }, '×')))),
    h('form', { onsubmit: (e) => {
      e.preventDefault();
      const value = add.value.trim();
      if (value && !tasks.includes(value)) saveTasks([...tasks, value]);
      todayPage('new-task');
    } }, h('label', { class: 'field' }, h('span', {}, 'Add your own'), h('div', { class: 'or' }, add, h('button', { class: 'btn', type: 'submit' }, 'Add'))))));
  if (focusId) { window.scrollTo(0, scroll); document.getElementById(focusId)?.focus({ preventScroll: true }); }
}

/* ---------- Routing ---------- */

const route = () => (['today', 'dog'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'check');

function render() {
  const page = route();
  for (const a of document.querySelectorAll('.tabs a')) {
    if (a.hash.slice(1) === page) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  if (page === 'today') todayPage();
  else if (page === 'dog' || !getDog()) dogPage();
  else if (result) showResult();
  else checkHome();
}

addEventListener('hashchange', () => { render(); focusHeading(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && route() === 'today') todayPage(); });
// Tapping Check, or the name at the top, while already there starts a new check.
for (const a of document.querySelectorAll('a[href="#check"]')) {
  a.addEventListener('click', (e) => {
    if (route() !== 'check' || !getDog()) return;
    e.preventDefault();
    request++;
    checkHome();
    focusHeading();
  });
}

// Every fresh load starts at Check, at the top. Pages the browser brings back from
// memory don't run this, so returning from Maps or WhatsApp keeps the screen.
history.scrollRestoration = 'manual';
if (location.hash !== '#check') history.replaceState(null, '', '#check');
render();
