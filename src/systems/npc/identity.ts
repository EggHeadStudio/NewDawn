import { appearanceOptions, isAppearance, type CharacterAppearance } from '../../appearance';

export type WorkerPersonality = 'prepared' | 'patient';
export interface GeneratedWorkerIdentity {
  version: 1;
  displayName: string;
  appearance: CharacterAppearance;
  personality: WorkerPersonality;
}

const feminineNames = [
  'Amara', 'Amina', 'Ana', 'Anika', 'Beatriz', 'Camila', 'Chika', 'Dalia',
  'Élodie', 'Fatima', 'Freya', 'Hana', 'Imani', 'Inés', 'Jaya', 'Keiko',
  'Kira', 'Layla', 'Lucía', 'Maya', 'Mei', 'Nadia', 'Nia', 'Noor',
  'Priya', 'Rosa', 'Salma', 'Sofía', 'Thandi', 'Yara', 'Yuki', 'Zuri',
  'Chloé', 'Isabela', 'Leila', 'Nóra',
] as const;
const masculineNames = [
  'Ahmed', 'Amir', 'Arun', 'Badr', 'Davi', 'Diego', 'Emil', 'Farid',
  'Gabriel', 'Hiro', 'Idris', 'Ibrahim', 'Jamal', 'Javier', 'Jonas', 'José',
  'Kenji', 'Kwame', 'Luca', 'Malik', 'Mateo', 'Nabil', 'Noah', 'Omar',
  'Pavel', 'Raj', 'Ravi', 'Samir', 'Santiago', 'Tariq', 'Theo', 'Victor',
  'Wei', 'Yusuf', 'Zain', 'Álvaro',
] as const;

function mix(seed: number, salt: number): number {
  let value = (seed ^ salt) >>> 0;
  value = Math.imul(value ^ (value >>> 16), 0x7feb352d) >>> 0;
  value = Math.imul(value ^ (value >>> 15), 0x846ca68b) >>> 0;
  return (value ^ (value >>> 16)) >>> 0;
}

export function generatedWorkerIdentity(worldSeed: number, appearanceSeed: number, slot: number): GeneratedWorkerIdentity {
  if (!Number.isInteger(slot) || slot < 0 || slot >= 70) throw new RangeError('Invalid generated worker slot');
  // Paired slots use different name lists, so all 70 bounded identities stay unique.
  const body = ((slot + (mix(worldSeed >>> 0, 0x27d4eb2d) & 1)) & 1) === 0 ? 'masculine' : 'feminine';
  const names = body === 'masculine' ? masculineNames : feminineNames;
  const displayName = names[(mix(worldSeed >>> 0, body === 'masculine' ? 0x23d6c9a1 : 0x54f72b35)
    + Math.floor(slot / 2)) % names.length];
  const pick = <T>(values: readonly T[], salt: number): T => values[mix(appearanceSeed, salt) % values.length];
  const appearance: CharacterAppearance = {
    body,
    face: pick(appearanceOptions.face, 0x1101),
    skin: pick(appearanceOptions.skin, 0x2202),
    hair: pick(appearanceOptions.hair, 0x3303),
    hairColor: pick(appearanceOptions.hairColor, 0x4404),
    facialHair: body === 'feminine' ? 'none' : pick(['none', 'beard', 'moustache'] as const, 0x5505),
    hat: pick(['none', 'none', 'cap', 'beanie'] as const, 0x6606),
    clothing: pick(['shirt', 'jacket'] as const, 0x7707),
    outfit: pick(appearanceOptions.outfit, 0x8808),
    height: pick(appearanceOptions.height, 0x9909),
  };
  const personality: WorkerPersonality = ((Math.floor(slot / 2) + mix(worldSeed >>> 0, 0x7a3254c1)) & 1) === 0
    ? 'prepared' : 'patient';
  return { version: 1, displayName, appearance, personality };
}

export function isGeneratedWorkerIdentity(value: unknown): value is GeneratedWorkerIdentity {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const identity = value as Record<string, unknown>;
  return identity.version === 1 && typeof identity.displayName === 'string' && identity.displayName.length <= 24
    && /^\p{L}[\p{L}\p{M}'-]*$/u.test(identity.displayName)
    && isAppearance(identity.appearance)
    && (identity.personality === 'prepared' || identity.personality === 'patient');
}
