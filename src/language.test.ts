import { expect, it } from 'vitest';
import { translate } from './language';

it('translates live resource counts, costs and ownership labels without changing the numbers', () => {
  expect(translate('Pack 65/120 units', 'fi')).toBe('Reppu 65/120 yksikköä');
  expect(translate('Open tools, pickaxe selected', 'fi')).toBe('Avaa työkalut, hakku valittu');
  expect(translate('Craft pickaxe, 2 wood and 3 stone', 'fi')).toBe('Valmista hakku, 2 puuta ja 3 kiveä');
  expect(translate('Deposit one Copper ore', 'fi')).toBe('Talleta yksi kuparimalmi');
  expect(translate('Save exported', 'en')).toBe('Save exported');
  expect(translate('Pinehaven', 'fi')).toBe('Pinehaven');
});

it('translates Taru cargo and overflow reasons, not only static menu headings', () => {
  const message = translate('Assigned: wood. Carrying 3 wood. No Storage has room for my delivery. I will keep it and deliver when space is available.', 'fi');
  expect(message).toContain('Tehtävä: puun keruu. Kannan 3 puuta.');
  expect(message).toContain('Tavarani eivät mahdu mihinkään varastoon');
  expect(translate('Pack full · Need 2 free units. Deposit resources in Storage or equip backpack.', 'fi'))
    .toBe('Reppu täynnä · Tarvitset 2 vapaata yksikköä. Talleta resursseja varastoon tai pue reppu.');
});

it('translates the desktop removal-mode control hint', () => {
  expect(translate('REMOVE MODE · Point and click · Right-drag camera · Esc exits', 'fi'))
    .toBe('PURKUTILA · Osoita ja klikkaa · Raahaa kameraa oikealla painikkeella · Esc poistuu');
  expect(translate('Right-drag camera · WASD move · E Service station · Space gather · B build', 'fi'))
    .toContain('E huoltopiste');
});

it('translates physical stone controls and hand-specific feedback', () => {
  expect(translate('Pick up nearby stone', 'fi')).toBe('Poimi lähellä oleva kivi');
  expect(translate('Stone in left hand · G swap · H pack · J drop', 'fi'))
    .toBe('Kivi vasemmassa kädessä · G vaihda · H reppuun · J pudota');
  expect(translate('Left hand holds the torch', 'fi')).toBe('Vasemmassa kädessä on soihtu');
});

it('translates prone controls and safety feedback', () => {
  expect(translate('Stand up', 'fi')).toBe('Nouse');
  expect(translate('Prone · press Jump or V to stand', 'fi')).toBe('Makuulla · nouse painamalla hyppyä tai V');
  expect(translate('Exit the current tool first', 'fi')).toBe('Sulje nykyinen työkalu ensin');
});

it('translates fence choices, iron costs and placement feedback', () => {
  expect(translate('Tall metal fence', 'fi')).toBe('Korkea metalliaita');
  expect(translate('4 iron ingots', 'fi')).toBe('4 rautaharkkoa');
  expect(translate('Tall metal fence · 4 iron ingots', 'fi')).toBe('Korkea metalliaita · 4 rautaharkkoa');
  expect(translate('Need 4 iron ingots', 'fi')).toBe('Tarvitset 4 rautaharkkoa');
});

it('translates Aino retaliation and cargo recovery', () => {
  expect(translate('Aino remembers your attack and refuses to join', 'fi'))
    .toBe('Aino muistaa hyökkäyksesi eikä suostu liittymään');
  expect(translate("TAKE AINO'S STONE", 'fi')).toBe('OTA AINON KIVET');
});
