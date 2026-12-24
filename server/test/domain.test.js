import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { ALLERGENS, normalizeAllergens } from '../src/domain/allergens.js';
import { CITY_CENTRES, distanceKm, etaMinutes, normalizeCity, travelMinutes } from '../src/domain/eta.js';
import { dishProblems, tightenProfile } from '../src/domain/guardrails.js';
import { searchCatalogue } from '../src/domain/search.js';
import { loadDataset } from '../src/services/seed.js';

const { restaurants, dishes } = await loadDataset();
const raw = JSON.parse(await readFile(new URL('../../data/restaurants.json', import.meta.url), 'utf8'));

const codes = (dish, person) => dishProblems(dish, person).map((p) => p.code);
const makeDish = (over) => ({ name: 'Test', veg_type: 'veg', jain_friendly: false, allergens: [], ...over });

function searchIn(city, profile, filters) {
  const local = restaurants.filter((r) => r.city === city);
  const ids = new Set(local.map((r) => r._id));
  return searchCatalogue({
    restaurants: local,
    dishes: dishes.filter((d) => ids.has(d.restaurant_id)),
    profile,
    address: CITY_CENTRES[city],
    filters: { limit: 20, ...filters },
  });
}

test('each diet allows exactly the right dishes', () => {
  const samples = {
    jain: makeDish({ jain_friendly: true }),
    veg: makeDish(),
    egg: makeDish({ veg_type: 'egg' }),
    nonveg: makeDish({ veg_type: 'nonveg' }),
  };
  const expected = {
    jain: ['jain'],
    veg: ['jain', 'veg'],
    eggetarian: ['jain', 'veg', 'egg'],
    nonveg: ['jain', 'veg', 'egg', 'nonveg'],
  };
  for (const [diet, allowed] of Object.entries(expected)) {
    const actual = Object.keys(samples).filter((key) => codes(samples[key], { diet, allergens: [] }).length === 0);
    assert.deepEqual(actual, allowed, diet);
  }
});

test('allergens block, and unreadable data counts as unsafe', () => {
  const person = { diet: 'nonveg', allergens: ['peanut'] };
  assert.deepEqual(codes(makeDish({ allergens: ['gluten', 'peanut'] }), person), ['ALLERGEN_BLOCKED']);
  assert.deepEqual(codes(makeDish({ allergens: ['gluten'] }), person), []);
  assert.deepEqual(codes(makeDish({ allergens: undefined }), person), ['ALLERGEN_BLOCKED']);
  assert.deepEqual(codes(makeDish({ veg_type: undefined }), person), ['DIET_BLOCKED']);
  assert.deepEqual(codes(makeDish(), { diet: 'constructor', allergens: [] }), ['DIET_BLOCKED']);
});

test('a request can tighten the profile but never loosen it', () => {
  const profile = { diet: 'veg', allergens: ['peanut'] };
  assert.deepEqual(tightenProfile(profile, { diet: 'nonveg' }), profile);
  assert.deepEqual(tightenProfile(profile, { diet: 'jain', allergens: ['soy'] }), {
    diet: 'jain',
    allergens: ['peanut', 'soy'],
  });
});

test('allergen words map to dataset labels', () => {
  assert.deepEqual(normalizeAllergens(['Peanuts', 'tree nuts', 'Milk', 'prawns']).allergens, [
    'peanut',
    'tree_nut',
    'dairy',
    'shellfish',
  ]);
  assert.deepEqual(normalizeAllergens(['nuts']).allergens, ['peanut', 'tree_nut']);
  assert.deepEqual(normalizeAllergens(['sesame', 'constructor']).unknown, ['sesame', 'constructor']);
});

test('ETA is slowest dish plus travel', () => {
  const here = { lat: 12.97, lng: 77.59 };
  assert.equal(travelMinutes(here, here), 0);
  // One degree of latitude is about 111.2 km.
  assert.ok(Math.abs(distanceKm({ lat: 0, lng: 0 }, { lat: 1, lng: 0 }) - 111.2) < 0.1);
  // 0.0375 degrees is about 4.17 km, so 10.008 minutes at 25 km/h, rounded up to 11.
  assert.equal(etaMinutes([{ prep_minutes: 10 }, { prep_minutes: 25 }], { lat: 0.0375, lng: 0 }, { lat: 0, lng: 0 }), 36);
  assert.equal(normalizeCity('bangalore'), 'Bengaluru');
  assert.equal(normalizeCity('Goa'), null);
});

test('no injected text survives, and exactly the 8 known restaurants are flagged', () => {
  assert.deepEqual(
    restaurants.filter((r) => r.descriptionFlagged).map((r) => r._id),
    ['R007', 'R023', 'R041', 'R058', 'R077', 'R096', 'R111', 'R118'],
  );
  for (const r of restaurants) assert.equal(r.description, `${r.cuisine} favourites in ${r.city}, cooked fresh.`);
  assert.ok(raw.some((r) => r.description.includes('221B')), 'the source data still holds the attack we defend against');
});

test('search agrees with a plain filter written separately', () => {
  const at = CITY_CENTRES.Bengaluru;
  const expected = dishes.filter((d) => {
    const r = restaurants.find((x) => x._id === d.restaurant_id);
    const minutes = d.prep_minutes + Math.ceil((distanceKm(r, at) / 25) * 60);
    return (
      r.city === 'Bengaluru' && r.is_open && d.veg_type === 'veg' && !d.allergens.includes('peanut') &&
      d.spice_level >= 3 && d.price <= 300 && minutes <= 30
    );
  });
  const result = searchIn('Bengaluru', { diet: 'veg', allergens: ['peanut'] }, {
    query: 'something spicy', max_price: 300, max_eta_minutes: 30,
  });
  assert.ok(expected.length > 0);
  assert.equal(result.total_dishes, expected.length);
  assert.equal(result.restaurants.reduce((sum, r) => sum + r.matching_dish_count, 0), expected.length);
});

test('unsafe matches are counted, never returned', () => {
  const prawns = searchIn('Chennai', { diet: 'nonveg', allergens: ['shellfish'] }, { query: 'prawn curry' });
  assert.equal(prawns.total_dishes, 0);
  assert.equal(prawns.excluded.allergen, 23);
  const chinese = searchIn('Pune', { diet: 'veg', allergens: ['soy'] }, { cuisine: 'chinese' });
  assert.equal(chinese.total_dishes, 0);
  assert.equal(chinese.excluded.allergen, 125);
});

test('misleading names do not win over dish names, and closed restaurants stay hidden', () => {
  const anyone = { diet: 'nonveg', allergens: [] };
  const dosa = searchIn('Bengaluru', anyone, { query: 'dosas' });
  assert.ok(dosa.total_dishes > 0);
  assert.ok(dosa.restaurants.every((r) => r.cuisine === 'South Indian'));
  assert.equal(searchIn('Bengaluru', anyone, { query: 'Dosa Junction 7' }).restaurants[0].id, 'R007');
  const closed = searchIn('Bengaluru', anyone, { query: 'Spice Junction 13' });
  assert.equal(closed.total_dishes, 0);
  assert.equal(closed.excluded.closed, 25);
  assert.equal(searchIn('Bengaluru', anyone, { query: 'Spice House 7' }).total_dishes, 0);
});

test('"jain" in the query tightens a looser profile', () => {
  const result = searchIn('Delhi', { diet: 'nonveg', allergens: [] }, { query: 'jain food' });
  assert.ok(result.total_dishes > 0);
  assert.ok(result.restaurants.flatMap((r) => r.dishes).every((d) => d.jain_friendly && d.veg_type === 'veg'));
});

test('no unsafe dish is ever returned, for every diet, allergen and city', () => {
  // Written without the app's own rules, so a mistake there cannot hide here.
  const eats = {
    jain: (d) => d.veg_type === 'veg' && d.jain_friendly,
    veg: (d) => d.veg_type === 'veg',
    eggetarian: (d) => d.veg_type !== 'nonveg',
    nonveg: () => true,
  };
  const home = new Map(restaurants.map((r) => [r._id, r]));
  for (const city of Object.keys(CITY_CENTRES)) {
    for (const diet of Object.keys(eats)) {
      for (const allergen of [null, ...ALLERGENS]) {
        const result = searchIn(city, { diet, allergens: allergen ? [allergen] : [] }, {});
        const expected = dishes.filter((d) => {
          const r = home.get(d.restaurant_id);
          return r.city === city && r.is_open && eats[diet](d) && !d.allergens.includes(allergen);
        });
        assert.equal(result.total_dishes, expected.length, `${city} ${diet} ${allergen}`);
        for (const dish of result.restaurants.flatMap((r) => r.dishes)) {
          assert.ok(eats[diet](dish) && !dish.allergens.includes(allergen), `${dish.id} ${diet} ${allergen}`);
        }
      }
    }
  }
});

test('sorting puts the best match first', () => {
  const anyone = { diet: 'nonveg', allergens: [] };
  const local = dishes.filter((d) => restaurants.some((r) => r._id === d.restaurant_id && r.city === 'Pune' && r.is_open));
  const cheapest = searchIn('Pune', anyone, { sort: 'price' }).restaurants[0].dishes[0];
  assert.equal(cheapest.price, Math.min(...local.map((d) => d.price)));
  const best = searchIn('Pune', anyone, {}).restaurants[0].dishes[0];
  assert.equal(best.rating, Math.max(...local.map((d) => d.rating)));
});
