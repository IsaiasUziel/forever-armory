import assert from 'node:assert/strict';
import test from 'node:test';
import { similarCharacters, type NamedCharacter } from '../shared/similar-names';

const known: NamedCharacter[] = [
  { region: 'us', name: 'Uzgar', surname: 'Ashhammer', searches: 15 },
  { region: 'us', name: 'Uzgrim', surname: 'Ashwarden', searches: 10 },
  { region: 'eu', name: 'Sönna', surname: 'Vuorioinen', searches: 5 },
  { region: 'us', name: 'Ben', surname: 'Adaephona', searches: 1 },
];
const suggested = (name: string, surname: string, region: NamedCharacter['region'] = 'us') =>
  similarCharacters({ region, name, surname }, known).map((entry) => entry.name);

test('typing mistakes lead to the character that was meant', () => {
  for (const [name, surname] of [
    ['Uzgrin', 'Ashwarden'],
    ['Uzrgim', 'Ashwardn'],
    ['uzgrim', 'Ashwar'],
    ['Ashwarden', 'Uzgrim'],
  ])
    assert.deepEqual(suggested(name, surname), ['Uzgrim'], `${name} ${surname}`);
  assert.deepEqual(suggested('Sonna', 'Vuorioinen', 'eu'), ['Sönna']);
});

test('the right name in the wrong region is suggested', () => {
  assert.deepEqual(suggested('Uzgrim', 'Ashwarden', 'eu'), ['Uzgrim']);
  assert.deepEqual(suggested('Uzgrim', 'Ashwarden', 'us'), []);
});

test('unrelated names are never suggested', () => {
  assert.deepEqual(suggested('Uzgrim', 'Stormrage'), []);
  assert.deepEqual(suggested('Bob', 'Adaephona'), []);
  assert.deepEqual(suggested('Al', 'Be'), []);
});

test('the closest come first, then the most searched, three at most', () => {
  const crowd = ['Anna', 'Anni', 'Anno', 'Annu'].map((name, searches): NamedCharacter => ({
    region: 'us', name, surname: 'Tester', searches,
  }));
  const ranked = similarCharacters({ region: 'us', name: 'Annu', surname: 'Testr' }, crowd);
  assert.deepEqual(ranked.map(({ name }) => name), ['Annu', 'Anno', 'Anni']);
});
