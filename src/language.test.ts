import { expect, it } from 'vitest';
import { translate } from './language';

it('translates corpse actions, safety feedback and finite food without changing counts', () => {
  const expected: Record<string, string> = {
    'Drop body': 'Laske ruumis', 'Carry body': 'Kanna ruumista', 'Harvest carcass': 'Ota lihaa',
    'Body dropped': 'Ruumis laskettu maahan',
    'No safe place to drop the body': 'Ruumiille ei löydy turvallista laskupaikkaa',
    'Empty your hands first': 'Tyhjennä ensin kätesi',
    'Carrying body — interact again to drop': 'Kannat ruumista — laske se toimintopainikkeella',
    'Drop the body first': 'Laske ensin ruumis maahan', 'Pack is full': 'Reppu on täynnä',
    'Harvested 3 food': 'Otettu 3 ruokaa',
  };
  for (const [english, finnish] of Object.entries(expected)) {
    expect(translate(english, 'fi')).toBe(finnish);
    expect(translate(english, 'en')).toBe(english);
  }
  expect(translate('deer defeated — interact with the fresh carcass to harvest', 'fi'))
    .toBe('Peura kaadettu — ota lihaa tuoreesta ruhosta toimintopainikkeella');
  expect(translate('Right-drag camera · WASD move · E Carry body · Space gather · B build', 'fi'))
    .toContain('E kanna ruumista');
  expect(translate('Nothing to interact with', 'fi')).toBe('Ei toimintokohdetta');
});

it('translates fleeing status for fixed and generated survivors', () => {
  expect(translate('Aino is fleeing', 'fi')).toBe('Aino pakenee');
  expect(translate('Élodie is fleeing', 'fi')).toBe('Élodie pakenee');
  expect(translate('Élodie · fleeing · fullness 37 · hydration 15 · stone 2', 'fi'))
    .toBe('Élodie · pakenee · kylläisyys 37 · nesteytys 15 · kivi 2');
});

it('translates live resource counts, costs and ownership labels without changing the numbers', () => {
  expect(translate('Pack 65/120 units', 'fi')).toBe('Reppu 65/120 yksikköä');
  expect(translate('Open tools, pickaxe selected', 'fi')).toBe('Avaa työkalut, hakku valittu');
  expect(translate('Craft pickaxe, 2 wood and 3 stone', 'fi')).toBe('Valmista hakku, 2 puuta ja 3 kiveä');
  expect(translate('Deposit one Copper ore', 'fi')).toBe('Talleta yksi kuparimalmi');
  expect(translate('Save exported', 'en')).toBe('Save exported');
  expect(translate('Pinehaven', 'fi')).toBe('Pinehaven');
  expect(translate('Storage holds up to 2400 resource units. Its visible supplies reflect its contents; survivors can bring gathered materials when there is room.', 'fi'))
    .toContain('2400 resurssiyksikköä');
  expect(translate('Independent survivors following you can step onto low wood or stone floors through open doors. Closed doors block them; routes may still stall.', 'fi'))
    .toContain('Suljetut ovet estävät kulun');
  expect(translate('Someone is in the doorway', 'fi')).toBe('Joku on oven tiellä');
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

it('translates Leena activity and retained cargo without changing their values', () => {
  expect(translate('Leena · delivering · fullness 37 · stone 2', 'fi'))
    .toBe('Leena · kuljettaa kiveä · kylläisyys 37 · kivi 2');
  expect(translate('Leena · waiting · fullness 10 · stone 0', 'en'))
    .toBe('Leena · waiting · fullness 10 · stone 0');
  expect(translate('No safe site found for Leena', 'fi')).toBe('Leenalle ei löytynyt turvallista paikkaa');
  expect(translate('Some survivors are waiting for a safe site', 'fi')).toBe('Osa selviytyjistä odottaa turvallista paikkaa');
});

it('translates scaled founders without changing their identity or needs', () => {
  for (const name of ['Elias', 'Maija', 'Onni', 'Helmi', 'Ville', 'Aava']) {
    expect(translate(`${name} · drinking · fullness 37 · hydration 15 · stone 2`, 'fi'))
      .toBe(`${name} · juo · kylläisyys 37 · nesteytys 15 · kivi 2`);
    expect(translate(`${name} is defending themself`, 'fi')).toBe(`${name} puolustautuu`);
  }
});

it('translates generated survivor messages without changing international names', () => {
  expect(translate('Élodie · drinking · fullness 37 · hydration 15 · stone 2', 'fi'))
    .toBe('Élodie · juo · kylläisyys 37 · nesteytys 15 · kivi 2');
  expect(translate('ÉLODIE · SURVIVOR', 'fi')).toBe('ÉLODIE · SELVIYTYJÄ');
  expect(translate('Close Élodie menu', 'fi')).toBe('Sulje valikko (Élodie)');
  expect(translate("TAKE ÉLODIE'S STONE", 'fi')).toBe('OTA KIVET · ÉLODIE');
  expect(translate('Élodie is defending themself', 'fi')).toBe('Élodie puolustautuu');
  expect(translate('An alien attacked Élodie', 'fi')).toBe('Alien hyökkäsi: Élodie');
  expect(translate('Élodie found Water', 'fi')).toBe('Élodie found Water');
});

it('translates home ownership, gifts and trust without changing names or values', () => {
  expect(translate('Owner: Unclaimed', 'fi')).toBe('Omistaja: Ei omistajaa');
  expect(translate('Owner: Vacant', 'fi')).toBe('Omistaja: Vapaa');
  expect(translate('Owner: Élodie', 'fi')).toBe('Omistaja: Élodie');
  expect(translate('GIVE HOME TO ÉLODIE', 'fi')).toBe('LAHJOITA KOTI · ÉLODIE');
  expect(translate('GIVE HOME TO WANDERER 1', 'fi')).toBe('LAHJOITA KOTI · VAELTAJA 1');
  expect(translate('Trust: 70', 'fi')).toBe('Luottamus: 70');
});

it('translates additional worker interactions while retaining their names and quantities', () => {
  expect(translate('Sini · delivering · fullness 37 · stone 2', 'fi'))
    .toBe('Sini · kuljettaa kiveä · kylläisyys 37 · kivi 2');
  expect(translate('Sini · drinking · fullness 37 · hydration 15 · stone 2', 'fi'))
    .toBe('Sini · juo · kylläisyys 37 · nesteytys 15 · kivi 2');
  expect(translate('Inspect a survivor with E or B to see their fullness and hydration. Thirsty survivors can drink water from Storage; they use real stored water.', 'fi'))
    .toContain('nesteytyksen');
  expect(translate("TAKE KAISA'S STONE", 'fi')).toBe('OTA KAISAN KIVET');
  expect(translate('Sini remembers your attack and refuses to join', 'fi'))
    .toBe('Sini muistaa hyökkäyksesi eikä suostu liittymään');
  expect(translate('Wanderer 1 · drinking · fullness 37 · hydration 15 · stone 2', 'fi'))
    .toBe('Vaeltaja 1 · juo · kylläisyys 37 · nesteytys 15 · kivi 2');
  expect(translate('WANDERER 1 · SURVIVOR', 'fi')).toBe('VAELTAJA 1 · SELVIYTYJÄ');
  expect(translate("TAKE WANDERER 1'S FOOD", 'fi')).toBe('OTA VAELTAJAN 1 RUOKA');
  expect(translate('Wanderer 1 · eating · fullness 37 · hydration 15 · stone 2 · food 1', 'fi'))
    .toBe('Vaeltaja 1 · syö · kylläisyys 37 · nesteytys 15 · kivi 2 · ruoka 1');
  expect(translate('Wanderer 1 · eating · fullness 37 · hydration 15 · stone 2 · food 1 · health 25', 'fi'))
    .toBe('Vaeltaja 1 · syö · kylläisyys 37 · nesteytys 15 · kivi 2 · ruoka 1 · terveys 25');
  expect(translate('Wanderer 1 · drinking · fullness 37 · hydration 15 · stone 2 · food 1 · water 2 · health 25', 'fi'))
    .toBe('Vaeltaja 1 · juo · kylläisyys 37 · nesteytys 15 · kivi 2 · ruoka 1 · vesi 2 · terveys 25');
  expect(translate('GIVE WATER', 'fi')).toBe('ANNA VETTÄ');
});
