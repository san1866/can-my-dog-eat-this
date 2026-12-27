import { findToxicFoods, matcher, mentions } from './toxic-foods.js';

const RANK = { safe: 0, caution: 1, unsure: 2, no: 3 };
const strictest = (...verdicts) =>
  verdicts.reduce((a, b) => (RANK[b] > RANK[a] ? b : a), 'safe');

// What an allergy covers beyond its own name.
const ALLERGY_WORDS = {
  chicken: ['chicken', 'poultry'],
  beef: ['beef'],
  dairy: ['dairy', '(?<!(?:coconut|almond|oat|soy|soya|rice)\\s)milk', 'cheese', 'paneer', 'curd', 'yogh?urt', 'whey', 'casein', 'cream', 'ghee', '(?<!(?:peanut|cocoa|almond|nut)\\s)butter'],
  wheat: ['wheat', 'gluten', 'bread', 'atta', 'maida', 'semolina', 'suji', 'pasta', 'noodles?', 'biscuits?', 'cookies?', 'roti', 'chapatis?', '(?<!(?:rice|corn|gram|almond|coconut|oat)\\s)flour'],
  egg: ['eggs?', 'albumen', 'mayonnaise'],
  fish: ['fish', 'salmon', 'tuna', 'sardines?', 'mackerel', 'trout'],
  soy: ['soy', 'soya', 'soybeans?', 'tofu'],
  lamb: ['lamb', 'mutton'],
};

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function findAllergens(allergies, texts) {
  return allergies.filter((allergy) => {
    const key = allergy.toLowerCase().trim();
    const base = key.replace(/s$/, '');
    if (!base) return false;
    const words = ALLERGY_WORDS[key] ?? ALLERGY_WORDS[base] ?? [`${escape(base)}(?:s|es)?`];
    const m = matcher(words);
    return texts.some((text) => text && mentions(text, m));
  });
}

/** Treats should stay within about 10% of the day's calories. Adults only. */
export function treatBudget(dog) {
  if (!dog?.weightKg || !dog.ageMonths || dog.ageMonths < 12) return null;
  return Math.round((70 * dog.weightKg ** 0.75 * 1.6 * 0.1) / 5) * 5;
}

const cleanList = (list, max) =>
  (Array.isArray(list) ? list : []).filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim()).slice(0, max);

/**
 * Turns the AI's reading into the verdict the owner sees.
 * `ai` is null when the AI could not be reached and only the typed text is known.
 */
export function decide({ ai, dog, note = '' }) {
  const ingredients = (ai?.ingredients ?? []).filter((i) => i?.name);
  const texts = [note, ai?.food_name, ...ingredients.map((i) => i.name)];
  const toxic = findToxicFoods(texts);
  const allergens = findAllergens(dog?.allergies ?? [], texts);

  const reasons = [];
  // Everything the rules know for certain goes first.
  for (const food of toxic) {
    const inText = [note, ai?.food_name].some((t) => t && mentions(t, food));
    const guessed = !inText && !ingredients.some((i) => i.source !== 'likely' && mentions(i.name, food));
    reasons.push({
      kind: food.level === 'no' ? 'toxic' : 'watch',
      title: guessed ? `${food.name}: usually in this` : food.name,
      text: food.why,
    });
  }
  for (const allergen of allergens) {
    reasons.push({
      kind: 'allergy',
      title: `Allergy: ${allergen}`,
      text: `You listed ${allergen.toLowerCase()} as an allergy, and this appears to contain it.`,
    });
  }

  const ruleVerdict = toxic.some((f) => f.level === 'no') || allergens.length
    ? 'no' : toxic.length ? 'caution' : 'safe';

  if (!ai) {
    // Without the AI we may repeat a warning, but never say something is safe.
    return ruleVerdict === 'safe' ? null : {
      verdict: strictest(ruleVerdict, 'caution'),
      food: note, ingredients: [], reasons, amount: '', signs: [], treatKcal: null, listOnly: true,
    };
  }

  let doubt = '';
  if (ai.subject === 'not_food') doubt = 'I can\'t see any food in this photo.';
  else if (ai.photo_quality === 'unclear') doubt = 'The photo is too unclear to be sure what this is.';
  else if (ai.subject === 'package_no_ingredient_list' || (ai.subject === 'package_with_ingredient_list' && !ai.ingredient_list_complete))
    doubt = 'I can\'t read the full ingredient list, so something harmful could be hidden. Try a photo of the back of the pack.';
  else if (ai.confidence === 'low' || (ai.confidence !== 'high' && ai.verdict === 'safe'))
    doubt = 'I\'m not certain enough about what this is.';

  const aiVerdict = ai.verdict in RANK ? ai.verdict : 'unsure';
  const verdict = strictest(ruleVerdict, aiVerdict, doubt ? 'unsure' : 'safe');

  if (doubt && verdict === 'unsure') reasons.unshift({ kind: 'unsure', title: 'Not enough to go on', text: doubt });
  // The AI's own reasons only appear when they support the final verdict.
  if (aiVerdict === verdict) {
    for (const text of cleanList(ai.reasons, 3)) reasons.push({ kind: 'dog', title: '', text });
  }
  if (!reasons.length) reasons.push({ kind: 'unsure', title: '', text: 'I couldn\'t confirm this is safe.' });

  const canEat = verdict === 'safe' || (verdict === 'caution' && aiVerdict !== 'no');
  return {
    verdict,
    food: String(ai.food_name || note || 'This food').slice(0, 80),
    ingredients: ingredients.slice(0, 40).map((i) => ({ name: String(i.name).slice(0, 60), source: i.source })),
    reasons: reasons.slice(0, 6),
    amount: canEat ? String(ai.amount || '').slice(0, 300) : '',
    signs: verdict === 'safe' ? [] : cleanList(ai.signs, 5),
    treatKcal: canEat ? treatBudget(dog) : null,
    listOnly: false,
  };
}
