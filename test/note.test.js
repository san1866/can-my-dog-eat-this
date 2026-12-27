import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ago, vetNote } from '../public/vet-note.js';
import { decide } from '../lib/verdict.js';
import { TOXIC_FOODS } from '../lib/toxic-foods.js';

const dog = { name: 'Bruno', breed: 'Beagle', ageMonths: 24, weightKg: 8, allergies: [] };
const now = new Date(2026, 11, 27, 17, 35);
const ai = {
  photo_quality: 'clear', subject: 'package_with_ingredient_list', food_name: 'Oat cookies', confidence: 'high', ingredient_list_complete: true,
  ingredients: [{ name: 'oats', source: 'label' }, { name: 'raisins', source: 'label' }], verdict: 'safe', reasons: [], amount: '', signs: [],
};

test('a full note carries the facts from the check, the profile and the form', () => {
  const check = { ...decide({ ai, dog, hasPhoto: true }), photo: true };
  const text = vetNote({ dog, check, food: 'Oat cookies', amount: 'about 6', when: new Date(2026, 11, 27, 16, 15), symptoms: [], noSymptoms: true, now });
  for (const part of ['Bruno, Beagle, 2 years, 8 kg', 'Eaten: Oat cookies', 'raisins (read on the label)', 'may be wrong', "about 6 (owner's estimate)", '27 Dec, 4:15 PM (about 1 hour 20 minutes ago)', 'none seen so far', 'not a diagnosis']) assert.ok(text.includes(part), `${part}\n${text}`);
  assert.ok(!text.includes('Still to find out'));
});

test('empty answers are marked, not guessed', () => {
  const text = vetNote({ dog, check: null, food: '', amount: '', when: null, symptoms: [], noSymptoms: false, now });
  assert.equal(text.match(/NOT KNOWN/g).length, 3);
  assert.ok(text.includes('NOT RECORDED') && text.includes('Still to find out: what was eaten, how much, when, symptoms'));
});

test('a changed food drops the scan\'s findings', () => {
  const check = { ...decide({ ai, dog, hasPhoto: true }), photo: true };
  assert.ok(!vetNote({ dog, check, food: 'A sock', amount: '', when: null, symptoms: [], noSymptoms: false, now }).includes('raisins'));
});

test('elapsed time reads naturally', () => {
  const back = (min) => ago(new Date(now - min * 60_000), now);
  assert.deepEqual([0, 1, 60, 125, 3000].map(back), ['just now', 'about 1 minute ago', 'about 1 hour ago', 'about 2 hours 5 minutes ago', 'about 2 days ago']);
});

test('every fixed rule has a source, and results say what set them off', () => {
  for (const f of TOXIC_FOODS) assert.match(f.source?.url ?? '', /^https:/, f.id);
  const where = (over, extra = {}) => decide({ ai: { ...ai, food_name: 'Dish', ingredients: [], ...over }, dog, ...extra }).reasons[0].trigger;
  assert.equal(where({ ingredients: [{ name: 'garlic powder', source: 'label' }] }).term, 'garlic powder');
  assert.equal(where({ ingredients: [{ name: 'garlic', source: 'likely' }] }, { hasPhoto: true }).where, 'likely');
  assert.equal(where({ ingredients: [{ name: 'garlic', source: 'seen' }] }, { hasPhoto: true }).where, 'photo');
  assert.equal(where({}, { note: 'rice with garlic' }).where, 'typed');
  assert.equal(where({ food_name: 'Garlic bread' }).where, 'name');
});

test('an answer with no rule behind it says so', () => {
  const r = decide({ ai: { ...ai, subject: 'plain_food', food_name: 'Carrot', ingredients: [], reasons: ['Low in calories.'] }, dog, note: 'carrot' });
  assert.equal(r.verdict, 'safe');
  assert.ok(r.doubts.some((d) => d.includes('No fixed rule matched')));
  assert.ok(r.doubts.some((d) => d.includes('only have the name you typed')));
});
