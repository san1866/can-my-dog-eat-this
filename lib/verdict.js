import { findToxicFoods, matcher, mentioned, mentions } from './toxic-foods.js';

const SUBJECTS = new Set(['plain_food', 'prepared_dish', 'package_with_ingredient_list', 'package_no_ingredient_list', 'not_food']);
const RANK = { safe: 0, caution: 1, unsure: 2, no: 3 };
const ABOUT_THIS_DOG = /\b(?:kg|weigh(?:s|t)?|size|pupp(?:y|ies)|senior|years?|months?)\b/i;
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
    const m = allergyMatcher(allergy);
    return m && texts.some((text) => text && mentions(text, m));
  });
}

function allergyMatcher(allergy) {
  const key = allergy.toLowerCase().trim();
  const base = key.replace(/s$/, '');
  return base ? matcher(ALLERGY_WORDS[key] ?? ALLERGY_WORDS[base] ?? [`${escape(base)}(?:s|es)?`]) : null;
}

/** Says which words set a rule off and where they came from, surest place first. */
function trigger(m, { ai, note, ingredients, hasPhoto }) {
  const from = (source) => ingredients.find((i) => i.source === source && mentions(i.name, m))?.name;
  const label = from('label');
  if (label) return { term: label, where: 'label', text: `Set off by “${label}” on the label.` };
  const typed = note && mentioned(note, m);
  if (typed) return { term: typed, where: 'typed', text: `Set off by “${typed}”, which you typed.` };
  const seen = from('seen');
  if (seen && hasPhoto) return { term: seen, where: 'photo', text: `Set off by “${seen}”, which I can see in the photo.` };
  if (ai?.food_name && mentions(ai.food_name, m)) return { term: ai.food_name, where: 'name', text: `Set off by what this appears to be: “${ai.food_name}”.` };
  const other = from('likely') ?? seen;
  return { term: other, where: 'likely', text: `Set off by “${other}”, which is usually in this. I couldn't see it.` };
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
export function decide({ ai, dog, note = '', hasPhoto = false }) {
  const ingredients = (ai?.ingredients ?? []).filter((i) => i?.name);
  const texts = [note, ai?.food_name, ...ingredients.map((i) => i.name)];
  const toxic = findToxicFoods(texts);
  const allergens = findAllergens(dog?.allergies ?? [], texts);

  const context = { ai, note, ingredients, hasPhoto };
  const reasons = [];
  // Everything the rules know for certain goes first.
  for (const food of toxic) {
    reasons.push({
      kind: food.level === 'no' ? 'toxic' : 'watch',
      title: food.name, text: food.why, trigger: trigger(food, context), source: food.source,
    });
  }
  for (const allergen of allergens) {
    reasons.push({
      kind: 'allergy',
      title: `Allergy: ${allergen}`,
      text: `You listed ${allergen.toLowerCase()} as an allergy, and this appears to contain it.`,
      trigger: trigger(allergyMatcher(allergen), context),
    });
  }

  const ruleVerdict = toxic.some((f) => f.level === 'no') || allergens.length
    ? 'no' : toxic.length ? 'caution' : 'safe';

  if (!ai) {
    // Without the AI we may repeat a warning, but never say something is safe.
    return ruleVerdict === 'safe' ? null : {
      verdict: strictest(ruleVerdict, 'caution'),
      food: note, ingredients: [], reasons, amount: '', signs: [], treatKcal: null, listOnly: true,
      doubts: ['The AI didn\'t answer, so only the words you typed were checked. Other ingredients could matter too.'],
    };
  }

  let doubt = '';
  if (!SUBJECTS.has(ai.subject)) doubt = 'The AI\'s answer was incomplete.';
  else if (ai.subject === 'not_food') doubt = 'I can\'t see any food in this photo.';
  else if (ai.photo_quality !== 'clear') doubt = 'The photo is too unclear to be sure what this is.';
  else if (ai.subject === 'package_no_ingredient_list' || (ai.subject === 'package_with_ingredient_list' && !ai.ingredient_list_complete))
    doubt = 'I can\'t read the full ingredient list, so something harmful could be hidden. Try a photo of the back of the pack.';
  else if (ai.confidence === 'low' || (ai.confidence !== 'high' && ai.verdict === 'safe'))
    doubt = 'I\'m not certain enough about what this is.';

  const aiVerdict = ai.verdict in RANK ? ai.verdict : 'unsure';
  const verdict = strictest(ruleVerdict, aiVerdict, doubt ? 'unsure' : 'safe');

  if (doubt && verdict === 'unsure') reasons.unshift({ kind: 'unsure', title: 'Not enough to go on', text: doubt });
  // The AI's own reasons only appear when they support the final verdict.
  if (aiVerdict === verdict) {
    // Next to a fixed "no", the AI usually repeats the rule. Keep only what it says about this dog.
    const said = cleanList(ai.reasons, 3);
    for (const text of ruleVerdict === 'no' ? said.filter((t) => ABOUT_THIS_DOG.test(t)).slice(0, 1) : said) reasons.push({ kind: 'dog', title: '', text });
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
    doubts: listDoubts({ ai, ingredients, reasons, hasPhoto, verdict }),
  };
}

/** What the owner should know we could not confirm. */
function listDoubts({ ai, ingredients, reasons, hasPhoto, verdict }) {
  const doubts = [];
  if (!hasPhoto) doubts.push('I only have the name you typed. I can\'t see the recipe, seasoning or preparation.');
  if (ai.confidence !== 'high') doubts.push('I\'m not fully certain what this food is.');
  if (ai.subject === 'package_with_ingredient_list' && !ai.ingredient_list_complete) doubts.push('I couldn\'t read every word of the ingredient list.');
  if (ai.subject === 'package_no_ingredient_list') doubts.push('I couldn\'t see an ingredient list.');
  if (hasPhoto && (ai.subject === 'plain_food' || ai.subject === 'prepared_dish')) doubts.push('A photo can\'t show hidden ingredients such as salt, onion powder or sweeteners.');
  const guessed = ingredients.filter((i) => i.source === 'likely').map((i) => i.name);
  if (guessed.length) doubts.push(`Usual in this food, but not confirmed: ${guessed.slice(0, 6).join(', ')}.`);
  if (verdict !== 'unsure' && !reasons.some((r) => r.source || r.kind === 'allergy')) doubts.push('No fixed rule matched, so this answer is the AI\'s judgement.');
  return doubts;
}
