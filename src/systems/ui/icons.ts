export const icons = {
  fists: '<path d="M5 11V8a2 2 0 0 1 4 0V6a2 2 0 0 1 4 0v1a2 2 0 0 1 4 0v2a2 2 0 0 1 3 2v4c0 3-2 5-5 5h-3c-3 0-5-2-6-4l-2-3a2 2 0 0 1 1-2Z"/><path d="M9 8v4m4-5v5m4-3v3"/>',
  stick: '<path d="m6 20 8-15c1-2 4-2 5 0s-1 4-2 5L9 21Z"/><path d="m7 16 3 2m-4 0 3 2"/>',
  axe: '<path d="m5 21 9-15 2 1L7 22Z"/><path d="M13 8 11 4c3 0 5-1 6-3 0 3 1 5 4 7l-4 3Z"/>',
  saw: '<path d="M3 16 15 4l5 2-1 5L7 21l-4-1Z"/><path d="m8 18 2 1m1-4 2 1m1-4 2 1m1-4 2 1M3 16l4 4"/>',
  stones: '<path d="m4 10 3-5 7-2 6 4 1 7-4 6-8 1-5-4Z"/><path d="m7 5 3 5-6 2m6-2 7 1 3-4m-3 4v9"/>',
  pickaxe: '<path d="M5 21 15 7m-2-2c3-2 6-1 8 2-3-1-5-1-7 1-2-1-4-1-7 0 1-2 3-3 6-3Z"/>',
  torch: '<path d="m9 12 2 9h2l2-9m-6 0h6M12 3c1 3 4 3 4 6a4 4 0 0 1-8 0c0-2 1-3 2-4 0 2 1 2 2 3 1-2 0-3 0-5Z"/>',
  pack: '<rect x="5" y="6" width="14" height="16" rx="3"/><path d="M9 6V4a3 3 0 0 1 6 0v2M5 13h14M9 13v4h6v-4"/>',
  wood: '<path d="m5 8 10-4 4 2v10l-10 4-4-2Z"/><path d="M9 20V10l10-4M5 8l4 2m4 2v5"/>',
  stone: '<path d="m3 14 4-8 8-2 6 7-3 8-10 1Z"/><path d="m7 6 3 6-7 2m7-2 7 1 4-2"/>',
  food: '<path d="M4 13h16c0 5-3 8-8 8s-8-3-8-8Zm3 0c0-4 2-6 5-7 3 1 5 3 5 7M12 6V3"/>',
  water: '<path d="M12 3S6 10 6 15a6 6 0 0 0 12 0c0-5-6-12-6-12Zm-3 13c.3 1.4 1.3 2 2.5 2"/>',
  mineral: '<path d="m4 15 3-8 6-3 7 5 1 7-5 4H8Z"/><path d="m7 7 4 4-3 9m3-9 9-2m-9 2 5 9"/>',
  ingot: '<path d="m6 8 2-4h8l2 4 3 10H3L6 8Zm0 0h12M3 18h18"/>',
  glass: '<path d="M7 3h10l-1 7-4 3-4-3-1-7Zm5 10v7m-4 1h8"/>',
  flame: '<path d="M12 2c1 4 5 5 5 10a5 5 0 0 1-10 0c0-3 1-5 3-7 0 3 1 4 2 5 2-3 0-5 0-8Z"/>',
} as const;
export type IconName = keyof typeof icons;
export const icon = (name: IconName) => `<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true">${icons[name]}</svg>`;
