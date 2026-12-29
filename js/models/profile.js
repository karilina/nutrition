// Profiil: päeva eesmärgid (ja hiljem muud üldseaded), mis kehtivad kõigis seadmetes.
import { num } from '../util.js';

export const PROFILE = 'profile.json';
const ID = 'profile';

export const defaultProfile = () => ({ id: ID, goals: { kcal: null, p: null, f: null, c: null }, retentionDays: null });

export function getProfile(items) {
  const p = items.find(x => x.id === ID);
  return p ? { ...defaultProfile(), ...p, goals: { ...defaultProfile().goals, ...(p.goals || {}) } } : defaultProfile();
}

// Vormi väärtused → { goals } või { error }
export function buildGoals({ kcal, p, f, c }) {
  const goals = { kcal: num(kcal), p: num(p), f: num(f), c: num(c) };
  if (Object.values(goals).some(v => v != null && v < 0)) return { error: 'Eesmärk ei saa olla negatiivne.' };
  return { goals };
}

export const hasGoals = profile => Object.values(profile.goals || {}).some(v => v != null && v > 0);
