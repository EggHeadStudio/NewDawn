export const ROVER_PROFILES = {
  rover: { name: 'rover', color: '#945441', speed: 14, acceleration: 5 },
  hatchback: { name: 'hatchback', color: '#557276', speed: 17, acceleration: 5.6 },
  pickup: { name: 'pickup', color: '#4e6653', speed: 15, acceleration: 4.7 },
  camper: { name: 'camper', color: '#c4b799', speed: 11, acceleration: 3.2 },
  sedan: { name: 'sedan', color: '#786368', speed: 20, acceleration: 6 },
  bus: { name: 'minibus', color: '#ae874c', speed: 9, acceleration: 2.8 },
} as const;

export type RoverVariant = keyof typeof ROVER_PROFILES;
const variants: readonly RoverVariant[] = ['rover', 'hatchback', 'pickup', 'camper', 'sedan', 'bus'];
export const roverVariantAt = (index: number) => variants[index % variants.length];
export const isRoverVariant = (value: unknown): value is RoverVariant =>
  typeof value === 'string' && Object.hasOwn(ROVER_PROFILES, value);
