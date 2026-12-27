import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decide, findAllergens, treatBudget } from '../lib/verdict.js';
import { findToxicFoods } from '../lib/toxic-foods.js';

const bruno = { breed: 'Beagle', ageMonths: 24, weightKg: 8, allergies: [] };
const reading = (over = {}) => ({
  photo_quality: 'clear', subject: 'plain_food', food_name: 'Carrot', confidence: 'high',
  ingredient_list_complete: false, ingredients: [{ name: 'carrot', source: 'seen' }],
  verdict: 'safe', reasons: ['Plain carrot is low in calories.'], amount: 'Two thin slices.', signs: [], ...over,
});
const ids = (...t) => findToxicFoods(t).map((f) => f.id);

test('a plain food can be safe', () => {
  const r = decide({ ai: reading(), dog: bruno });
  assert.equal(r.verdict, 'safe');
  assert.equal(r.amount, 'Two thin slices.');
});

test('the AI cannot call a listed toxic food safe', () => {
  for (const name of ['raisin cookies', 'dark chocolate', 'garlic bread', 'onion powder', 'E967', 'birch sugar', 'Zante currants', 'macadamia nut', 'imli chutney', 'kishmish', 'प्याज', 'chicken bones', 'masala chai']) {
    const r = decide({ ai: reading({ food_name: name, ingredients: [] }), dog: bruno });
    assert.equal(r.verdict, 'no', name);
    assert.equal(r.amount, '', name);
    assert.ok(!r.reasons.some((x) => x.text.includes('low in calories')), name);
  }
});

test('a toxic ingredient beats an unclear photo and a safe-sounding name', () => {
  const r = decide({ ai: reading({ photo_quality: 'unclear', food_name: 'Dog biscuit', ingredients: [{ name: 'raisins', source: 'label' }] }), dog: bruno });
  assert.equal(r.verdict, 'no');
});

test('the typed note is checked even if the AI ignores it', () => {
  assert.equal(decide({ ai: reading(), dog: bruno, note: 'cooked with garlic' }).verdict, 'no');
});

test('caution foods cannot be safe but can be stricter', () => {
  assert.equal(decide({ ai: reading({ food_name: 'Avocado', ingredients: [] }), dog: bruno }).verdict, 'caution');
  assert.equal(decide({ ai: reading({ food_name: 'Avocado', ingredients: [], verdict: 'no' }), dog: bruno }).verdict, 'no');
});

test('doubt becomes not sure', () => {
  for (const over of [
    { photo_quality: 'unclear' }, { confidence: 'low' }, { confidence: 'medium' }, { subject: 'not_food' },
    { subject: 'package_no_ingredient_list' }, { subject: 'package_with_ingredient_list', ingredient_list_complete: false }, { verdict: 'banana' },
  ]) {
    const r = decide({ ai: reading(over), dog: bruno });
    assert.equal(r.verdict, 'unsure', JSON.stringify(over));
    assert.equal(r.amount, '');
  }
  assert.equal(decide({ ai: reading({ subject: 'package_with_ingredient_list', ingredient_list_complete: true }), dog: bruno }).verdict, 'safe');
});

test('an allergy changes the verdict for the same food', () => {
  const ai = reading({ food_name: 'Boiled chicken', ingredients: [{ name: 'chicken', source: 'seen' }] });
  assert.equal(decide({ ai, dog: bruno }).verdict, 'safe');
  assert.equal(decide({ ai, dog: { ...bruno, allergies: ['Chicken'] } }).verdict, 'no');
});

test('allergy groups and look-alikes', () => {
  assert.deepEqual(findAllergens(['Dairy'], ['paneer']), ['Dairy']);
  assert.deepEqual(findAllergens(['Dairy'], ['peanut butter', 'coconut milk']), []);
  assert.deepEqual(findAllergens(['Eggs'], ['eggplant']), []);
  assert.deepEqual(findAllergens(['Eggs'], ['boiled egg']), ['Eggs']);
  assert.deepEqual(findAllergens(['pumpkin (raw'], ['pumpkin']), []);
});

test('absent ingredients and look-alike words do not trigger the list', () => {
  assert.deepEqual(ids('plain rice, no onion'), []);
  assert.deepEqual(ids('onion-free kibble', 'without garlic', 'no added xylitol'), []);
  assert.deepEqual(ids('steamed rice', 'boneless chicken', 'teaspoon', 'gingerbread spice', 'grapefruit'), []);
  assert.deepEqual(ids('no onion but garlic'), ['allium']);
  assert.deepEqual(ids('no salt, onion'), ['allium']);
  assert.deepEqual(ids('black currant'), ['ribes']);
  assert.deepEqual(ids('blackcurrants'), ['ribes']);
  assert.deepEqual(ids('sugar alcohol'), []);
});

test('without the AI, the list warns but never clears a food', () => {
  assert.equal(decide({ ai: null, dog: bruno, note: 'grapes' }).verdict, 'no');
  assert.equal(decide({ ai: null, dog: bruno, note: 'carrot' }), null);
});

test('treat budget is for adults with a weight', () => {
  assert.equal(treatBudget(bruno), 55);
  assert.equal(treatBudget({ ...bruno, ageMonths: 5 }), null);
  assert.equal(treatBudget(null), null);
});

test('AI reasons that only repeat a fixed no are left out', () => {
  const r = decide({ ai: reading({ food_name: 'Chocolate', ingredients: [], verdict: 'no', reasons: ['Chocolate is toxic to dogs.', 'At 8 kg, even a small piece matters.'] }), dog: bruno });
  assert.deepEqual(r.reasons.filter((x) => x.kind === 'dog').map((x) => x.text), ['At 8 kg, even a small piece matters.']);
  assert.deepEqual(ids('wild mushroom', 'mushroom'), ['wild-mushroom']);
});
