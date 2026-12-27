// Builds the note an owner sends to a vet. It records facts and says what is not
// known. It must never diagnose, reassure or suggest waiting.
const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const clock = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });
export const stamp = (d) => `${day.format(d)}, ${clock.format(d)}`;

export function ago(from, now) {
  const minutes = Math.floor((now - from) / 60_000);
  if (minutes < 1) return 'just now';
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  if (minutes < 60) return `about ${plural(minutes, 'minute')} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours >= 48) return `about ${Math.floor(hours / 24)} days ago`;
  return `about ${plural(hours, 'hour')}${minutes % 60 ? ` ${plural(minutes % 60, 'minute')}` : ''} ago`;
}

export function describeAge(months) {
  const y = Math.floor(months / 12), m = months % 12;
  return [y && `${y} year${y === 1 ? '' : 's'}`, m && `${m} month${m === 1 ? '' : 's'}`].filter(Boolean).join(' ');
}

const FROM = { label: 'read on the label', typed: 'typed by the owner', photo: 'seen in the photo', name: 'from the food\'s name', likely: 'usual in this food, not confirmed' };

/**
 * check is the scan this note started from, or null. It only counts while the
 * owner still says the same food was eaten.
 */
export function vetNote({ dog, food, amount, when, symptoms, noSymptoms, check, now = new Date() }) {
  const same = check && food === check.food;
  const unknown = [!food && 'what was eaten', !amount && 'how much', !when && 'when', !noSymptoms && !symptoms.length && 'symptoms'].filter(Boolean);
  const concerns = same ? check.reasons.filter((r) => r.kind === 'toxic' && r.trigger) : [];
  const label = same ? check.ingredients.filter((i) => i.source === 'label').map((i) => i.name) : [];
  return [
    `NOTE FOR THE VET: ${dog.name} may have eaten something harmful`,
    '',
    `Dog: ${[dog.name, dog.breed || 'breed not known', describeAge(dog.ageMonths), `${dog.weightKg} kg`].join(', ')}`,
    `Allergies: ${dog.allergies.length ? dog.allergies.join(', ') : 'none listed'}`,
    `Eaten: ${food || 'NOT KNOWN'}`,
    same && `Food identified by: ${check.photo ? 'AI reading of a photo, may be wrong' : 'the owner'}`,
    ...concerns.map((r) => `Possible harmful ingredient: ${r.trigger.term} (${FROM[r.trigger.where]})`),
    label.length > 0 && `Label ingredients read by AI: ${label.join(', ')}`,
    `How much: ${amount ? `${amount} (owner's estimate)` : 'NOT KNOWN'}`,
    `When: ${when ? `${stamp(when)} (${ago(when, now)})` : 'NOT KNOWN'}`,
    `Symptoms: ${noSymptoms ? 'none seen so far' : symptoms.length ? symptoms.join(', ') : 'NOT RECORDED'}`,
    unknown.length > 0 && `Still to find out: ${unknown.join(', ')}`,
    '',
    `Written ${stamp(now)}. Owner's report, not a diagnosis.`,
  ].filter((line) => line !== false && line !== null && line !== undefined).join('\n');
}
