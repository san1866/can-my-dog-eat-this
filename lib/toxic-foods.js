// The fixed safety list. The AI never sees a way to override it: lib/verdict.js
// applies it after the AI answers and can only make a verdict stricter.
//
// level "no"      -> the verdict is always No
// level "caution" -> the verdict can never be better than Caution
//
// Sources: ASPCA "People Foods to Avoid Feeding Your Pets", Merck Veterinary Manual
// (grape, raisin and tamarind toxicosis), GoodRx Pet Health "What foods are
// poisonous to dogs". Hindi names are included because owners type them.

const SOURCES = [
  // ---- Always No ----
  { id: 'xylitol', level: 'no', name: 'Xylitol',
    match: ['xylitol', 'birch sugar', 'birch bark extract', 'e ?967'],
    why: 'Xylitol can crash a dog\'s blood sugar and damage the liver, even in small amounts.' },
  { id: 'chocolate', level: 'no', name: 'Chocolate or cocoa',
    match: ['choc(?:olate)?s?', 'chocolatey', 'choco', 'cocoa', 'cacao', 'nutella', 'brownies?', 'चॉकलेट'],
    why: 'Chocolate contains theobromine and caffeine, which can cause vomiting, an abnormal heartbeat and seizures. Darker is worse.' },
  { id: 'grape', level: 'no', name: 'Grapes, raisins or currants',
    match: ['grapes?', 'raisins?', 'sultanas?', '(?<!(?:black|red|white)[\\s-]?)currants?', 'kishmish', 'kismis', 'munakka', 'angoor', 'draksha?', 'अंगूर', 'किशमिश', 'मुनक्का'],
    why: 'Grapes and raisins can cause sudden kidney failure in dogs, and there is no dependable safe amount.' },
  { id: 'tamarind', level: 'no', name: 'Tamarind or cream of tartar',
    match: ['tamarind', 'imli', 'cream of tartar', 'इमली'],
    why: 'Tamarind and cream of tartar contain tartaric acid, the compound linked to kidney injury from grapes.' },
  { id: 'allium', level: 'no', name: 'Onion, garlic or chives',
    match: ['onions?', 'garlic', 'leeks?', 'chives?', 'shallots?', 'scallions?', 'pyaa?z', 'lah?sun', 'lehsun', 'प्याज', 'प्याज़', 'लहसुन'],
    why: 'Onion, garlic and chives damage a dog\'s red blood cells and can cause anaemia. Cooked and powdered forms count too.' },
  { id: 'macadamia', level: 'no', name: 'Macadamia nuts',
    match: ['macadamias?'],
    why: 'Macadamia nuts can cause weakness, vomiting, tremors and overheating in dogs.' },
  { id: 'alcohol', level: 'no', name: 'Alcohol',
    match: ['(?<!(?:sugar|cetyl|stearyl|cetearyl)\\s)alcohol', 'alcoholic', 'beers?', 'wine(?!\\s+vinegar)', 'whiske?y', 'vodka', 'rum', 'gin', 'brandy', 'liqueurs?', 'champagne', 'hops'],
    why: 'Alcohol can cause breathing trouble, tremors, coma and death in dogs.' },
  { id: 'caffeine', level: 'no', name: 'Caffeine',
    match: ['caffeine', 'coffee', 'espresso', 'tea', 'teabags?', 'chai', 'matcha', 'guarana', 'energy drinks?', 'चाय', 'कॉफी', 'कॉफ़ी'],
    why: 'Caffeine can cause hyperactivity, an abnormal heartbeat, tremors and seizures in dogs.' },
  { id: 'dough', level: 'no', name: 'Raw yeast dough',
    match: ['(?:raw|uncooked|unbaked|yeast|bread|pizza)\\s+(?:\\w+\\s+)?dough'],
    why: 'Raw dough keeps rising in the stomach, which can twist it, and it makes alcohol as it ferments.' },
  { id: 'bones', level: 'no', name: 'Bones',
    match: ['(?:cooked|chicken|turkey|mutton|lamb|fish|pork|beef|rib)\\s+bones?', 'bones', 't-bone', 'bone-in'],
    why: 'Bones can splinter, choke a dog or block and pierce the gut.' },
  { id: 'wild-mushroom', level: 'no', name: 'Wild mushrooms',
    match: ['(?:wild|foraged|unidentified|unknown)\\s+mushrooms?', 'toadstools?'],
    why: 'Some wild mushrooms are deadly, and they are hard to tell apart.' },
  { id: 'mould', level: 'no', name: 'Mouldy food',
    match: ['mou?ldy?', 'mou?lds', 'rotten', 'spoil(?:ed|t)'],
    why: 'Mould can produce toxins that cause tremors and liver failure.' },
  { id: 'star-fruit', level: 'no', name: 'Star fruit',
    match: ['star\\s?fruits?', 'carambola', 'kamrakh'],
    why: 'Star fruit contains oxalates that can harm a dog\'s kidneys.' },
  { id: 'rhubarb', level: 'no', name: 'Rhubarb',
    match: ['rhubarb'],
    why: 'Rhubarb contains soluble oxalates that can cause kidney failure.' },
  { id: 'nutmeg', level: 'no', name: 'Nutmeg',
    match: ['nutmeg', 'jaiphal'],
    why: 'Nutmeg contains myristicin, which can cause a racing heart, disorientation and seizures in larger amounts.' },
  { id: 'raw-fish', level: 'no', name: 'Raw fish',
    match: ['raw\\s+(?:\\w+\\s+)?(?:fish|salmon|trout|tuna)', 'sushi', 'sashimi'],
    why: 'Raw fish can carry parasites and bacteria that make dogs seriously ill.' },

  // ---- Never better than Caution ----
  { id: 'avocado', level: 'caution', name: 'Avocado',
    match: ['avocados?', 'guacamole'],
    why: 'Avocado is fatty and contains persin, which can upset a dog\'s stomach. The stone can block the gut.' },
  { id: 'dairy', level: 'caution', name: 'Dairy',
    match: ['(?<!(?:coconut|almond|oat|soy|soya|rice)\\s)milk', 'ice\\s?cream', 'cream(?!\\s+of\\s+tartar)', 'paneer', 'cheese', 'दूध', 'पनीर'],
    why: 'Many dogs digest dairy badly, so it can cause diarrhoea.' },
  { id: 'nuts', level: 'caution', name: 'Nuts',
    match: ['almonds?', 'walnuts?', 'pecans?', 'pistachios?', 'cashews?', 'mixed nuts', 'badam', 'akhrot', 'kaju'],
    why: 'Nuts are very fatty and can cause vomiting or pancreatitis. Whole ones are a choking risk.' },
  { id: 'raw-animal', level: 'caution', name: 'Raw meat or egg',
    match: ['raw\\s+(?:\\w+\\s+)?(?:meat|chicken|beef|pork|mutton|lamb|eggs?|turkey)', 'undercooked'],
    why: 'Raw meat and eggs can carry Salmonella and E. coli.' },
  { id: 'stone-fruit', level: 'caution', name: 'Stone fruit',
    match: ['cherr(?:y|ies)', 'apricots?', 'peach(?:es)?', 'plums?', 'nectarines?'],
    why: 'The stones, stems and leaves contain cyanide compounds, and stones can choke a dog or block the gut.' },
  { id: 'green-tomato', level: 'caution', name: 'Tomato',
    match: ['tomato(?:es)?'],
    why: 'Ripe tomato flesh is considered safe, but the green parts and stems contain solanine.' },
  { id: 'mushroom', level: 'caution', name: 'Mushroom',
    match: ['mushrooms?'],
    why: 'Only plain shop-bought mushrooms are an option. Anything picked outdoors could be deadly.' },
  { id: 'ribes', level: 'caution', name: 'Black, red or white currants',
    match: ['(?:black|red|white)[\\s-]?currants?'],
    why: 'These differ from Zante currants, which are dried grapes, but labels mix them up. Check which one it is.' },
  { id: 'cola', level: 'caution', name: 'Soft drink',
    match: ['colas?', 'coke', 'pepsi', 'soda'],
    why: 'Soft drinks are sugary, and many contain caffeine or sweeteners.' },
  { id: 'sugar-free', level: 'caution', name: 'Sugar-free product',
    match: ['sugar[\\s-]?free', 'chewing gum'],
    why: 'Sugar-free products can contain xylitol, which is dangerous for dogs. Read every sweetener on the label.' },
  { id: 'smoked-fish', level: 'caution', name: 'Smoked fish',
    match: ['smoked\\s+(?:salmon|fish|trout)', 'lox'],
    why: 'Smoked fish is very salty.' },
];

// \b does not understand Devanagari, so word edges are spelled out.
const START = '(?<![\\p{L}\\p{M}])';
const END = '(?![\\p{L}\\p{M}])';
export const wordRegex = (alternatives) =>
  new RegExp(`${START}(?:${alternatives.join('|')})${END}`, 'iu');

// "no onion", "without garlic" and "onion-free" are not onion or garlic.
const negatedRegex = (alternatives) => {
  const any = `(?:${alternatives.join('|')})`;
  return new RegExp(
    `${START}(?:no|non|without|zero|free of|free from)[\\s-]+(?:added\\s+)?${any}${END}|${START}${any}[\\s-]+free${END}`,
    'giu');
};

export const TOXIC_FOODS = SOURCES.map((food) => ({
  ...food,
  regex: wordRegex(food.match),
  negated: negatedRegex(food.match),
}));

export function mentions(text, { regex, negated }) {
  return regex.test(String(text).normalize('NFC').replace(negated, ' ; '));
}

/** Every fixed-list food named in the given strings, strictest first. */
export function findToxicFoods(texts) {
  return TOXIC_FOODS
    .filter((food) => texts.some((text) => text && mentions(text, food)))
    .sort((a, b) => (a.level === b.level ? 0 : a.level === 'no' ? -1 : 1));
}

export const matcher = (alternatives) => ({
  regex: wordRegex(alternatives),
  negated: negatedRegex(alternatives),
});
