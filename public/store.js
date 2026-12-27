// Everything about the dog stays in this browser. There is no account or database.
const read = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } };

export const getDog = () => {
  const dog = read('dog');
  return dog && dog.name && dog.weightKg && dog.ageMonths ? { ...dog, allergies: dog.allergies ?? [] } : null;
};
export const saveDog = (dog) => write('dog', dog);

const dayKey = (d = new Date()) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

const starterTasks = (dog) => [
  'Fresh water in a clean bowl',
  ...(dog && dog.ageMonths < 6 ? ['Breakfast', 'Lunch', 'Dinner'] : ['Morning meal', 'Evening meal']),
  ...(dog && dog.ageMonths < 12 ? ['Short, gentle walk', 'Toilet break after each meal'] : ['Walk']),
  'Brush teeth',
  'Look over ears, paws and coat',
];

export function getTasks(dog) {
  const saved = read('tasks');
  const tasks = Array.isArray(saved) ? saved : starterTasks(dog);
  const done = read('done');
  return { tasks, done: done?.day === dayKey() ? done.items : [] };
}
export const saveTasks = (tasks) => write('tasks', tasks);
export const saveDone = (items) => write('done', { day: dayKey(), items });

// An unfinished vet note survives a refresh, or the phone closing the page while
// the owner is in WhatsApp. It lasts only for this tab, and half a day at most.
const DRAFT_MS = 12 * 60 * 60 * 1000;
export function getDraft() {
  try {
    const draft = JSON.parse(sessionStorage.getItem('vet-note'));
    return draft && Date.now() - draft.savedAt < DRAFT_MS ? draft : null;
  } catch { return null; }
}
export const saveDraft = (draft) => { try { sessionStorage.setItem('vet-note', JSON.stringify({ ...draft, savedAt: Date.now() })); } catch { /* the note on screen still works */ } };
export const clearDraft = () => { try { sessionStorage.removeItem('vet-note'); } catch { /* nothing saved */ } };
