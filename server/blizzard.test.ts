import assert from 'node:assert/strict';
import test from 'node:test';
import { BlizzardClient, characterSlug, trustedAsset } from './blizzard';

const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
const profile = {
  id: 42,
  name: 'Thordin',
  surname: 'Stoneheart',
  level: 24,
  race: { id: 3, name: 'Dwarf' },
  character_class: { id: 2, name: 'Paladin' },
  ruleset: { id: 2, name: 'Normal' },
  gender: { type: 'MALE' },
};

async function characterWithTalents(groups: unknown[], level: number) {
  const fetcher: typeof fetch = async (input) => {
    const url = new URL(String(input));
    if (url.hostname === 'oauth.battle.net')
      return json({ access_token: 'test-token', expires_in: 3600 });
    if (url.pathname === '/profile/wow/character/thordin-stoneheart')
      return json({ ...profile, level });
    if (url.pathname.endsWith('/specializations'))
      return json({ specialization_groups: groups });
    return json({}, 404);
  };
  return new BlizzardClient(
    { clientId: 'id', clientSecret: 'secret' },
    fetcher,
  ).character('us', 'Thordin', 'Stoneheart');
}

function talentBranch(name: string, points: number) {
  return {
    specialization: { name },
    spent_points: points,
    talents: [{ talent: { name: `${name} talent` }, talent_rank: points }],
  };
}

test('active talents include all branches and derive unspent points', async () => {
  const character = await characterWithTalents([
    {
      is_active: false,
      specializations: [talentBranch('Holy', 20)],
    },
    {
      is_active: true,
      specializations: [
        talentBranch('Holy', 8),
        talentBranch('Protection', 1),
        talentBranch('Retribution', 10),
      ],
    },
  ], 30);
  const build = character.specialization;
  assert.equal(build?.name, 'Retribution');
  assert.equal(build?.spentPoints, 19);
  assert.equal(build?.totalPoints, 21);
  assert.equal(build?.unspentPoints, 2);
  assert.deepEqual(build?.branches.map((branch) => branch.spentPoints), [8, 1, 10]);
  assert.deepEqual(build?.talents.map((talent) => talent.name), [
    'Holy talent', 'Protection talent', 'Retribution talent',
  ]);
});

test('dual spec counts only the active group regardless of branch order', async () => {
  const character = await characterWithTalents([
    { is_active: false, specializations: [talentBranch('Arms', 31), talentBranch('Fury', 13)] },
    { is_active: true, specializations: [talentBranch('Arms', 7), talentBranch('Protection', 39), talentBranch('Fury', 2)] },
  ], 57);
  assert.equal(character.specialization?.name, 'Protection');
  assert.equal(character.specialization?.spentPoints, 48);
  assert.equal(character.specialization?.unspentPoints, 0);
});

test('an explicitly empty active build has all level-derived points unspent', async () => {
  const character = await characterWithTalents([
    { is_active: true, specializations: [] },
  ], 11);
  assert.equal(character.specialization?.spentPoints, 0);
  assert.equal(character.specialization?.totalPoints, 2);
  assert.equal(character.specialization?.unspentPoints, 2);
});

test('missing branch point counts fall back to talent ranks and levels below ten have no budget', async () => {
  const character = await characterWithTalents([
    {
      is_active: true,
      specializations: [{
        specialization: { name: 'Holy' },
        talents: [{ talent: { name: 'Spiritual Focus' }, talent_rank: 5 }],
      }, talentBranch('Protection', 1)],
    },
  ], 16);
  assert.equal(character.specialization?.spentPoints, 6);
  assert.equal(character.specialization?.unspentPoints, 1);
  const beginner = await characterWithTalents([
    { is_active: true, specializations: [] },
  ], 9);
  assert.equal(beginner.specialization?.totalPoints, 0);
  assert.equal(beginner.specialization?.unspentPoints, 0);
});

test('missing active groups never substitute an inactive build or invent point counts', async () => {
  for (const groups of [[], [{ is_active: false, specializations: [talentBranch('Holy', 16)] }]]) {
    const character = await characterWithTalents(groups, 25);
    assert.equal(character.specialization, null);
    assert.ok(character.warnings.some((warning) => warning.includes('active talent group')));
  }
});

test('points outside the level budget remain unknown instead of reporting zero remaining', async () => {
  const character = await characterWithTalents([
    { is_active: true, specializations: [talentBranch('Holy', 17)] },
  ], 25);
  assert.equal(character.specialization?.spentPoints, 17);
  assert.equal(character.specialization?.totalPoints, 16);
  assert.equal(character.specialization?.unspentPoints, null);
  assert.ok(character.warnings.some((warning) => warning.includes('level-based talent budget')));
});

test('Forever slugs support Unicode and never include a realm', () => {
  assert.equal(
    characterSlug('  Thordin ', 'Stoneheart '),
    'thordin-stoneheart',
  );
  assert.equal(characterSlug('Éowyn', 'Stoneheart'), 'éowyn-stoneheart');
});

test('Blizzard calls use server authorization, Forever namespaces, and realmless paths', async () => {
  const seen: URL[] = [];
  let tokenRequests = 0;
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    if (url.hostname === 'oauth.battle.net') {
      tokenRequests++;
      assert.equal(init?.body, 'grant_type=client_credentials');
      return json({ access_token: 'private-test-token', expires_in: 3600 });
    }
    // The model catalog lives on Wowhead, not Blizzard: no bearer token.
    if (url.hostname === 'wow.zamimg.com') return json({});
    assert.equal(
      (init?.headers as Record<string, string>).Authorization,
      'Bearer private-test-token',
    );
    seen.push(url);
    if (url.pathname.endsWith('/equipment'))
      return json({
        equipped_items: [
          {
            item: { id: 3198 },
            name: 'Hammer',
            slot: { type: 'MAIN_HAND' },
            quality: { type: 'UNCOMMON' },
            level: { value: 23 },
            inventory_type: { type: 'TWOHWEAPON', name: 'Two-Hand' },
            item_subclass: { name: 'Mace', id: 5 },
            binding: { type: 'ON_ACQUIRE', name: 'Binds when picked up' },
            stats: [
              { type: { name: 'Stamina' }, value: 5, display: { display_string: '+5 Stamina' } },
              { type: { name: 'Spirit' }, value: 10, is_equip_bonus: true, display: { display_string: '+10 Spirit' } },
            ],
            weapon: {
              damage: { display_string: '65 - 99 Damage' },
              attack_speed: { display_string: 'Speed 3.20' },
              dps: { display_string: '(25.6 damage per second)' },
            },
            enchantments: [{ display_string: 'Enchanted: Crusader', enchantment_slot: { type: 'PERMANENT' } }],
            spells: [{ spell: { id: 1 }, description: 'Chance on hit: Holyfire.' }],
            requirements: {
              level: { value: 20, display_string: 'Requires Level 20' },
              playable_classes: { links: [], display_string: 'Classes: Paladin' },
            },
            set: {
              item_set: { name: 'Forge Regalia', id: 9 },
              items: [
                { item: { name: 'Hammer', id: 3198 }, is_equipped: true },
                { item: { name: 'Gloves', id: 3199 } },
              ],
              effects: [
                { display_string: '(1) Set: +1 Strength.', required_count: 1 },
                { display_string: '(2) Set: +2 Strength.', required_count: 2 },
              ],
            },
            durability: { value: 63, display_string: 'Durability 63 / 100' },
            sell_price: { value: 7459 },
            // A field Blizzard reshapes must not cost the item its tooltip.
            unique_equipped: { unexpected: true },
          },
        ],
      });
    if (url.pathname.endsWith('/statistics'))
      return json({
        health: 742,
        power: 586,
        power_type: { name: 'Mana' },
        strength: { effective: 68 },
        melee_crit: { value: 4.5 },
      });
    if (url.pathname.endsWith('/character-media'))
      return json({
        assets: [
          {
            key: 'main-raw',
            value: 'https://render.worldofwarcraft.com/forever-us/test.png',
          },
        ],
      });
    if (url.pathname.endsWith('/appearance'))
      return json({
        items: [
          { id: 3198, slot: { type: 'MAIN_HAND' }, internal_slot_id: 15 },
        ],
        customizations: [
          {
            option: { name: 'Hair Color' },
            choice: { id: 597, display_order: 7 },
          },
        ],
      });
    if (url.pathname.endsWith('/professions'))
      return json({
        primaries: [
          {
            profession: { id: 186, name: 'Mining' },
            tiers: [
              {
                skill_points: 59,
                max_skill_points: 75,
                tier: { id: 2946, name: 'Mining' },
                known_recipes: [{ id: 3324, name: 'Smelt Copper' }],
              },
            ],
          },
        ],
        secondaries: [
          {
            profession: { id: 185, name: 'Cooking' },
            tiers: [
              {
                skill_points: 115,
                max_skill_points: 150,
                tier: { id: 2939, name: 'Cooking' },
                known_recipes: [{ id: 1871, name: 'Crocolisk Steak' }],
              },
            ],
          },
        ],
      });
    if (url.pathname === '/data/wow/media/profession/186')
      return json({
        assets: [{ key: 'icon', value: 'https://render.worldofwarcraft.com/icons/mining.jpg' }],
      });
    if (url.pathname === '/data/wow/media/profession/185')
      return json({ assets: [{ key: 'icon', value: 'javascript:alert(1)' }] });
    if (url.pathname.endsWith('/specializations'))
      return json({
        specialization_groups: [
          {
            is_active: true,
            specializations: [
              {
                specialization: { id: 184, name: 'Retribution' },
                spent_points: 4,
                talents: [
                  {
                    talent: { id: 135237, name: 'Deflection' },
                    spell_tooltip: {
                      spell: { id: 20060 },
                      description: 'Increases your Parry chance by 4%.',
                    },
                    talent_rank: 4,
                  },
                ],
              },
            ],
          },
        ],
      });
    if (url.pathname.endsWith('/quests'))
      return json({
        in_progress: [{ id: 96044, name: 'Camping 101: Blacksmithing' }],
        completed: {},
      });
    if (url.pathname === '/data/wow/quest/96044')
      return json({
        area: { id: 1, name: 'Dun Morogh' },
        description: 'Light a fire.',
        rewards: { experience: 700, money: { value: 2200 } },
      });
    if (url.pathname === '/data/wow/media/spell/20060')
      return json({
        assets: [{ key: 'icon', value: 'https://render.worldofwarcraft.com/icons/parry.jpg' }],
      });
    if (url.pathname === '/data/wow/talent/135237')
      return json({
        rank_descriptions: [1, 2, 3, 4, 5].map((rank) => ({
          rank,
          description: `Increases your Parry chance by ${rank}%.`,
        })),
      });
    if (url.pathname === '/data/wow/item/3198')
      return json({ appearances: [{ id: 100 }] });
    if (url.pathname === '/data/wow/item-appearance/100')
      return json({ item_display_info_id: 19645 });
    if (url.pathname === '/data/wow/media/item/3198')
      return json({
        assets: [
          {
            key: 'icon',
            value: 'https://render.worldofwarcraft.com/icons/hammer.jpg',
          },
        ],
      });
    assert.equal(url.pathname, '/profile/wow/character/thordin-stoneheart');
    return json(profile);
  };
  const client = new BlizzardClient(
    { clientId: 'id', clientSecret: 'secret' },
    fetcher,
  );
  const character = await client.character('us', 'Thordin', 'Stoneheart');
  assert.equal(character.source, 'blizzard');
  assert.equal(character.stats.find((s) => s.label === 'Strength')?.value, 68);
  assert.equal(
    character.stats.find((s) => s.label === 'Melee crit')?.unit,
    '%',
  );
  assert.equal(character.equipment[0].displayId, 19645);
  assert.equal(character.equipment[0].modelSlot, 21);
  assert.equal(character.appearance.hairColor, 597);
  assert.deepEqual(character.appearance.choices, [597]);
  assert.equal(character.professions[0].name, 'Mining');
  assert.equal(character.professions[0].tiers[0].level, 59);
  assert.equal(character.professions[0].tiers[0].recipes[0].name, 'Smelt Copper');
  assert.equal(character.professions[0].kind, 'primary');
  assert.equal(
    character.professions[0].icon,
    'https://render.worldofwarcraft.com/icons/mining.jpg',
  );
  assert.equal(character.professions[1].name, 'Cooking');
  assert.equal(character.professions[1].kind, 'secondary');
  assert.equal(character.professions[1].tiers[0].level, 115);
  assert.equal(character.professions[1].icon, undefined, 'untrusted icons are dropped');
  assert.equal(character.specialization?.name, 'Retribution');
  assert.equal(character.specialization?.talents[0].rank, 4);
  assert.equal(character.specialization?.talents[0].maxRank, 5);
  assert.deepEqual(character.questsInProgress[0], {
    id: 96044,
    name: 'Camping 101: Blacksmithing',
    area: 'Dun Morogh',
    level: 6,
    description: 'Light a fire.',
    experience: 700,
    moneyCopper: 2200,
  });
  assert.equal(character.equipment[0].twoHanded, true);
  assert.deepEqual(character.equipment[0].enchantments, ['Enchanted: Crusader']);
  assert.deepEqual(character.equipment[0].details, {
    binding: 'Binds when picked up',
    slotType: 'Two-Hand',
    subclass: 'Mace',
    damage: '65 - 99 Damage',
    speed: 'Speed 3.20',
    dps: '(25.6 damage per second)',
    lines: [{ text: '+5 Stamina' }, { text: '+10 Spirit', bonus: true }],
    spells: ['Chance on hit: Holyfire.'],
    requirements: ['Requires Level 20', 'Classes: Paladin'],
    set: {
      name: 'Forge Regalia',
      equipped: 1,
      items: [
        { name: 'Hammer', equipped: true },
        { name: 'Gloves', equipped: false },
      ],
      effects: [
        { text: '(1) Set: +1 Strength.', active: true, pieces: 1 },
        { text: '(2) Set: +2 Strength.', active: false, pieces: 2 },
      ],
    },
    durability: 'Durability 63 / 100',
    sellPrice: 7459,
    unique: undefined,
    armor: undefined,
    description: undefined,
  });
  assert.equal(
    character.specialization?.talents[0].icon,
    'https://render.worldofwarcraft.com/icons/parry.jpg',
  );
  assert.equal(
    character.media.render,
    'https://render.worldofwarcraft.com/forever-us/test.png',
  );
  assert.ok(
    seen.every(
      (url) =>
        url.searchParams.get('namespace') ===
        (url.pathname.startsWith('/data/')
          ? 'static-forever-us'
          : 'profile-forever-us'),
    ),
  );
  const calls = seen.length;
  await client.character('us', 'Thordin', 'Stoneheart');
  assert.deepEqual(
    seen.slice(calls).map((url) => url.pathname),
    ['/profile/wow/character/thordin-stoneheart/quests/completed'],
    'only the long list of finished quests is asked for again',
  );
  assert.equal(tokenRequests, 1);
  assert.ok(!JSON.stringify(character).includes('private-test-token'));
});

test('retail static data fills display IDs only when the item icon confirms identity', async () => {
  const seen: URL[] = [];
  const fetcher: typeof fetch = async (input) => {
    const url = new URL(String(input));
    if (url.hostname === 'oauth.battle.net')
      return json({ access_token: 'test', expires_in: 3600 });
    if (url.hostname === 'wow.zamimg.com')
      return url.pathname === '/modelviewer/live/meta/armor/7/3083.json'
        ? json({})
        : json({}, 404);
    seen.push(url);
    const namespace = url.searchParams.get('namespace');
    const forever = namespace === 'static-forever-us';
    const retail = namespace === 'static-us';
    if (url.pathname.endsWith('/equipment'))
      return json({
        equipped_items: [
          {
            item: { id: 6087 },
            name: 'Chausses of Westfall',
            slot: { type: 'LEGS' },
            quality: { type: 'UNCOMMON' },
            level: { value: 18 },
            media: { id: 6087 },
          },
          {
            item: { id: 279899 },
            name: 'Catacomb Cloak',
            slot: { type: 'BACK' },
            quality: { type: 'UNCOMMON' },
            level: { value: 20 },
            media: { id: 279899 },
          },
        ],
      });
    if (url.pathname.endsWith('/appearance'))
      return json({ items: [], customizations: [] });
    if (forever && url.pathname === '/data/wow/media/item/6087')
      return json({
        assets: [
          {
            key: 'icon',
            value:
              'https://render.worldofwarcraft.com/us/icons/56/inv_pants_03.jpg',
          },
        ],
      });
    if (forever && url.pathname === '/data/wow/media/item/279899')
      return json({
        assets: [
          {
            key: 'icon',
            value:
              'https://render.worldofwarcraft.com/us/icons/56/inv_misc_cape_18.jpg',
          },
        ],
      });
    if (retail && url.pathname === '/data/wow/media/item/6087')
      return json({
        assets: [
          {
            key: 'icon',
            value:
              'https://render.worldofwarcraft.com/us/icons/56/inv_pants_03.jpg',
          },
        ],
      });
    if (retail && url.pathname === '/data/wow/media/item/279899')
      return json({
        assets: [
          {
            key: 'icon',
            value:
              'https://render.worldofwarcraft.com/us/icons/56/inv_misc_cape_19.jpg',
          },
        ],
      });
    if (retail && url.pathname === '/data/wow/item/6087')
      return json({ appearances: [{ id: 1234 }] });
    if (retail && url.pathname === '/data/wow/item-appearance/1234')
      return json({ item_display_info_id: 3083 });
    if (url.pathname.endsWith('thordin-stoneheart')) return json(profile);
    return json({}, 404);
  };
  const character = await new BlizzardClient(
    { clientId: 'id', clientSecret: 'secret' },
    fetcher,
  ).character('us', 'Thordin', 'Stoneheart');
  const legs = character.equipment.find((item) => item.slot === 'LEGS');
  const cloak = character.equipment.find((item) => item.slot === 'BACK');
  assert.equal(legs?.displayId, 3083);
  assert.equal(legs?.modelSlot, 7);
  assert.equal(
    cloak?.displayId,
    undefined,
    'an icon mismatch must never borrow a retail model for a Forever-only item',
  );
  assert.equal(
    cloak?.modelMissing,
    true,
    'a visible piece with no model anywhere must be disclosed',
  );
  assert.equal(legs?.modelMissing, undefined);
  assert.ok(
    !seen.some(
      (url) =>
        url.searchParams.get('namespace') === 'static-us' &&
        (url.pathname === '/data/wow/item/279899' ||
          url.pathname === '/data/wow/item-appearance/279899'),
    ),
    'the mismatched item must not reach retail item data',
  );
});

test('robes resolve through the viewer robe slot and unrendered items are flagged', async () => {
  const catalog: string[] = [];
  const fetcher: typeof fetch = async (input) => {
    const url = new URL(String(input));
    if (url.hostname === 'oauth.battle.net')
      return json({ access_token: 'test', expires_in: 3600 });
    if (url.hostname === 'wow.zamimg.com') {
      catalog.push(url.pathname);
      return url.pathname === '/modelviewer/live/meta/armor/20/12699.json'
        ? json({})
        : json({}, 404);
    }
    const namespace = url.searchParams.get('namespace');
    const forever = namespace === 'static-forever-us';
    if (url.pathname.endsWith('/equipment'))
      return json({
        equipped_items: [
          {
            item: { id: 2034 },
            name: 'Scholarly Robes',
            slot: { type: 'CHEST' },
            inventory_type: { type: 'ROBE', name: 'Chest' },
            quality: { type: 'RARE' },
            level: { value: 25 },
            media: { id: 2034 },
          },
          {
            item: { id: 281306 },
            name: 'Flamescarred Spellbook',
            slot: { type: 'OFF_HAND' },
            inventory_type: { type: 'HOLDABLE', name: 'Held In Off-hand' },
            quality: { type: 'UNCOMMON' },
            level: { value: 31 },
            media: { id: 281306 },
          },
        ],
      });
    if (url.pathname.endsWith('/appearance'))
      return json({
        items: [
          { slot: { type: 'CHEST' }, display_id: 12699 },
          { slot: { type: 'OFF_HAND' }, display_id: 752982 },
        ],
        customizations: [],
      });
    if (forever && url.pathname === '/data/wow/media/item/2034')
      return json({
        assets: [
          {
            key: 'icon',
            value:
              'https://render.worldofwarcraft.com/us/icons/56/inv_chest_cloth_04.jpg',
          },
        ],
      });
    if (forever && url.pathname === '/data/wow/media/item/281306')
      return json({
        assets: [
          {
            key: 'icon',
            value:
              'https://render.worldofwarcraft.com/us/icons/56/inv_misc_book_01.jpg',
          },
        ],
      });
    if (url.pathname.endsWith('thordin-stoneheart') || url.pathname.endsWith('fel-drok'))
      return json({
        ...profile,
        name: 'Fel',
        surname: 'Drok',
        race: { id: 7, name: 'Gnome' },
        character_class: { id: 9, name: 'Warlock' },
      });
    return json({}, 404);
  };
  const character = await new BlizzardClient(
    { clientId: 'id', clientSecret: 'secret' },
    fetcher,
  ).character('us', 'Fel', 'Drok');
  const robe = character.equipment.find((item) => item.slot === 'CHEST');
  const book = character.equipment.find((item) => item.slot === 'OFF_HAND');
  assert.equal(robe?.displayId, 12699);
  assert.equal(
    robe?.modelSlot,
    20,
    'robes are stored in the viewer robe slot, not the chest slot',
  );
  assert.equal(robe?.modelMissing, undefined);
  assert.ok(catalog.includes('/modelviewer/live/meta/armor/20/12699.json'));
  assert.ok(
    !catalog.includes('/modelviewer/live/meta/armor/5/12699.json'),
    'a known robe must not fall back to the chest metadata',
  );
  assert.equal(book?.displayId, 752982);
  assert.equal(book?.modelSlot, 22);
  assert.equal(
    book?.modelMissing,
    true,
    'a display ID absent from the viewer catalog must be disclosed',
  );
});

test('an unknown primary model resolves through a verified item appearance', async () => {
  const catalog: string[] = [];
  const fetcher: typeof fetch = async (input) => {
    const url = new URL(String(input));
    if (url.hostname === 'oauth.battle.net')
      return json({ access_token: 'test', expires_in: 3600 });
    if (url.hostname === 'wow.zamimg.com') {
      catalog.push(url.pathname);
      return url.pathname === '/modelviewer/live/meta/armor/5/222222.json'
        ? json({})
        : json({}, 404);
    }
    if (url.pathname.endsWith('/equipment'))
      return json({
        equipped_items: [
          {
            item: { id: 9999 },
            name: 'Scaled Vest',
            slot: { type: 'CHEST' },
            inventory_type: { type: 'CHEST', name: 'Chest' },
            quality: { type: 'UNCOMMON' },
            level: { value: 20 },
            media: { id: 9999 },
          },
        ],
      });
    if (url.pathname.endsWith('/appearance'))
      return json({
        items: [{ slot: { type: 'CHEST' }, display_id: 111111 }],
        customizations: [],
      });
    if (url.pathname === '/data/wow/media/item/9999')
      return json({
        assets: [
          {
            key: 'icon',
            value:
              'https://render.worldofwarcraft.com/us/icons/56/inv_chest_02.jpg',
          },
        ],
      });
    if (url.pathname === '/data/wow/item/9999')
      return json({ appearances: [{ id: 11 }, { id: 12 }] });
    if (url.pathname === '/data/wow/item-appearance/11')
      return json({ item_display_info_id: 111111 });
    if (url.pathname === '/data/wow/item-appearance/12')
      return json({ item_display_info_id: 222222 });
    if (url.pathname.endsWith('thordin-stoneheart')) return json(profile);
    return json({}, 404);
  };
  const character = await new BlizzardClient(
    { clientId: 'id', clientSecret: 'secret' },
    fetcher,
  ).character('eu', 'Thordin', 'Stoneheart');
  const vest = character.equipment.find((item) => item.slot === 'CHEST');
  assert.equal(vest?.displayId, 222222);
  assert.equal(vest?.modelSlot, 5);
  assert.equal(
    vest?.modelMissing,
    undefined,
    'a verified alternate appearance must not be disclosed as missing',
  );
  assert.ok(catalog.includes('/modelviewer/live/meta/armor/5/111111.json'));
  assert.ok(catalog.includes('/modelviewer/live/meta/armor/5/222222.json'));
});

test('spell catalog covers every class, filters races, and excludes talents', async () => {
  const fetcher: typeof fetch = async () => {
    throw new Error('the spell catalog must not hit the network');
  };
  const client = new BlizzardClient(
    { clientId: 'id', clientSecret: 'secret' },
    fetcher,
  );

  for (const characterClass of [
    'Druid',
    'Hunter',
    'Mage',
    'Paladin',
    'Priest',
    'Rogue',
    'Shaman',
    'Warlock',
    'Warrior',
  ]) {
    const catalog = await client.spellCatalog('us', characterClass);
    assert.equal(catalog.available, true, `${characterClass} must be mapped`);
    assert.ok(catalog.spells.length > 0, `${characterClass} must have spells`);
    assert.ok(catalog.tabs.length > 0, `${characterClass} must have tabs`);
    assert.ok(
      catalog.spells.every(
        (spell) =>
          !spell.icon ||
          spell.icon.startsWith(
            'https://render.worldofwarcraft.com/us/icons/56/',
          ),
      ),
      `${characterClass} icons must use Blizzard's CDN`,
    );
  }

  const paladin = await client.spellCatalog('us', 'Paladin');
  const holyLight = paladin.spells.find(
    (spell) => spell.key === 'paladin-holy-light',
  );
  assert.equal(
    holyLight?.icon,
    'https://render.worldofwarcraft.com/us/icons/56/spell_holy_holybolt.jpg',
  );
  assert.equal(holyLight?.ranks[0].level, 1);
  assert.equal(holyLight?.ranks[0].spellId, 635);
  assert.equal(holyLight?.ranks.at(-1)?.level, 60);
  assert.equal(
    paladin.spells.find((spell) => spell.key === 'paladin-judgement')?.name,
    'Judgement',
  );
  assert.ok(paladin.spells.some((spell) => spell.key === 'voice-of-truth'));
  assert.ok(!paladin.spells.some((spell) => spell.key === 'paladin-holy-shock'));
  assert.ok(
    !paladin.spells.some((spell) => spell.key === 'paladin-sense-undead'),
  );

  const warlock = await client.spellCatalog('us', 'Warlock');
  assert.deepEqual(
    warlock.tabs.map((tab) => tab.label),
    ['Affliction', 'Demonology', 'Destruction'],
  );
  const corruption = warlock.spells.find(
    (spell) => spell.key === 'warlock-corruption',
  );
  assert.equal(corruption?.ranks[0].level, 4);
  assert.equal(corruption?.ranks[0].spellId, 172);
  assert.equal(
    warlock.spells.find(
      (spell) => spell.key === 'warlock-portal-of-summoning',
    )?.name,
    'Portal of Summoning',
  );

  const warrior = await client.spellCatalog('us', 'Warrior');
  assert.equal(
    warrior.spells.find((spell) => spell.key === 'warrior-rend')?.name,
    'Rend',
  );

  const mage = await client.spellCatalog('us', 'Mage');
  assert.equal(
    mage.spells.find((spell) => spell.key === 'mage-study')?.name,
    'Study',
  );
  assert.equal(
    mage.spells.find((spell) => spell.key === 'mage-mage-armor')?.name,
    'Mage Armor',
  );

  const dwarfPriest = await client.spellCatalog('us', 'Priest', 'Dwarf');
  assert.ok(
    dwarfPriest.spells.some((spell) => spell.key === 'priest-desperate-prayer'),
  );
  assert.equal(
    dwarfPriest.spells.find((spell) => spell.key === 'priest-chastise')?.name,
    'Chastise',
  );
  assert.ok(
    !dwarfPriest.spells.some(
      (spell) => spell.key === 'priest-devouring-plague',
    ),
  );

  const undeadPriest = await client.spellCatalog('us', 'Priest', 'Undead');
  assert.ok(
    undeadPriest.spells.some(
      (spell) => spell.key === 'priest-devouring-plague',
    ),
  );
  assert.ok(
    !undeadPriest.spells.some(
      (spell) => spell.key === 'priest-desperate-prayer',
    ),
  );

  const nightElfPriest = await client.spellCatalog('us', 'Priest', 'Night Elf');
  assert.ok(
    nightElfPriest.spells.some((spell) => spell.key === 'priest-starshards'),
  );

  const gnomePriest = await client.spellCatalog('us', 'Priest', 'Gnome');
  assert.ok(
    gnomePriest.spells.some(
      (spell) => spell.key === 'priest-confounding-flash',
    ),
  );
  assert.ok(
    !gnomePriest.spells.some((spell) => spell.key === 'priest-starshards'),
  );

  const highOrderMage = await client.spellCatalog(
    'us',
    'Mage',
    'High Order Skyborne',
  );
  assert.ok(
    highOrderMage.spells.some(
      (spell) => spell.key === 'mage-teleport-ironforge',
    ),
  );

  const skyborneMage = await client.spellCatalog('us', 'Mage', 'Skyborne');
  assert.ok(
    !skyborneMage.spells.some(
      (spell) => spell.key === 'mage-teleport-ironforge',
    ),
  );

  const unknown = await client.spellCatalog('us', 'Bard');
  assert.equal(unknown.available, false);
  assert.deepEqual(unknown.tabs, []);
  assert.deepEqual(unknown.spells, []);
});

test('partial endpoint failures preserve the profile and disclose missing data', async () => {
  const fetcher: typeof fetch = async (input) => {
    const url = new URL(String(input));
    if (url.hostname === 'oauth.battle.net')
      return json({ access_token: 'test', expires_in: 3600 });
    return url.pathname.endsWith('thordin-stoneheart')
      ? json(profile)
      : json({}, 404);
  };
  const character = await new BlizzardClient(
    { clientId: 'id', clientSecret: 'secret' },
    fetcher,
  ).character('eu', 'Thordin', 'Stoneheart');
  assert.equal(character.level, 24);
  assert.deepEqual(character.equipment, []);
  assert.deepEqual(character.media, { render: undefined, avatar: undefined });
  assert.ok(character.warnings.some((w) => w.includes('render')));
  assert.ok(character.warnings.some((w) => w.includes('Equipment')));
});

test('an outage marks the profile incomplete, a missing resource does not', async () => {
  let questStatus = 503;
  const fetcher: typeof fetch = async (input) => {
    const url = new URL(String(input));
    if (url.hostname === 'oauth.battle.net')
      return json({ access_token: 'test', expires_in: 3600 });
    if (url.pathname.endsWith('thordin-stoneheart')) return json(profile);
    if (url.pathname.endsWith('/quests'))
      return json({ in_progress: [{ id: 7, name: 'A Quest' }] });
    if (url.pathname === '/data/wow/quest/7') {
      if (questStatus === 0) throw new TypeError('network');
      return questStatus === 200
        ? json({ area: { name: 'Dun Morogh' } })
        : json({}, questStatus);
    }
    return json({}, 404);
  };
  const client = new BlizzardClient({ clientId: 'id', clientSecret: 'secret' }, fetcher);
  const load = () => client.character('us', 'Thordin', 'Stoneheart');
  for (const status of [503, 429, 0]) {
    questStatus = status;
    const [first, second] = await Promise.all([load(), load()]);
    assert.equal(first.incomplete, true, String(status));
    assert.equal(second.incomplete, true, String(status));
    assert.equal(first.questsInProgress[0].area, undefined);
  }
  questStatus = 200;
  const healed = await load();
  assert.equal(healed.incomplete, undefined);
  assert.equal(healed.questsInProgress[0].area, 'Dun Morogh');
  questStatus = 404;
  const missing = await new BlizzardClient({ clientId: 'id', clientSecret: 'secret' }, fetcher)
    .character('us', 'Thordin', 'Stoneheart');
  assert.equal(missing.incomplete, undefined);
});

test('expired authorization is refreshed exactly once', async () => {
  let tokenRequests = 0;
  let profileRequests = 0;
  const fetcher: typeof fetch = async (input) => {
    if (String(input).includes('oauth.battle.net'))
      return json({
        access_token: `token-${++tokenRequests}`,
        expires_in: 3600,
      });
    return ++profileRequests === 1 ? json({}, 401) : json(profile);
  };
  const client = new BlizzardClient(
    { clientId: 'id', clientSecret: 'secret' },
    fetcher,
  );
  await client.request('us', '/profile/wow/character/thordin-stoneheart');
  assert.equal(tokenRequests, 2);
  assert.equal(profileRequests, 2);
});

test('assets cannot point to arbitrary protocols or deceptive hosts', () => {
  assert.equal(trustedAsset('javascript:alert(1)'), undefined);
  assert.equal(
    trustedAsset('https://render.worldofwarcraft.com.attacker.test/x'),
    undefined,
  );
  assert.equal(trustedAsset('http://render.worldofwarcraft.com/x'), undefined);
  assert.equal(
    trustedAsset('https://render.worldofwarcraft.com/x'),
    'https://render.worldofwarcraft.com/x',
  );
});

test('talent trees keep one class, sit on a four-column grid, and drop parked nodes', async () => {
  const node = (id: number, talentId: number, name: string, row: number, col: number, extra = {}) => ({
    id,
    display_row: row,
    display_col: col,
    ranks: [
      {
        rank: 2,
        tooltip: {
          talent: { id: talentId, name },
          spell_tooltip: { spell: { id: talentId * 10 }, description: `${name} 2`, power_cost: null },
        },
      },
      {
        rank: 1,
        tooltip: {
          talent: { id: talentId, name },
          spell_tooltip: { spell: { id: talentId * 10 }, description: `${name} 1`, cast_time: 'Passive' },
        },
      },
    ],
    ...extra,
  });
  const tree = (spec: string, nodes: unknown[]) => ({ name: spec, playable_specialization: { id: 1, name: spec }, spec_talent_nodes: nodes });
  const paths: string[] = [];
  const fetcher: typeof fetch = async (input) => {
    const url = new URL(String(input));
    if (url.hostname === 'oauth.battle.net')
      return json({ access_token: 'test-token', expires_in: 3600 });
    paths.push(`${url.pathname}?${url.searchParams.get('namespace')}`);
    const href = (path: string) => ({ key: { href: `https://us.api.blizzard.com/data/wow/talent-tree/${path}?namespace=static-1.60.1_1-forever-us` } });
    if (url.pathname === '/data/wow/talent-tree/index')
      return json({
        class_talent_trees: [{ ...href('1117'), name: 'Warrior' }, { ...href('1100'), name: 'Paladin' }],
        spec_talent_trees: [
          { ...href('1100/playable-specialization/594'), name: 'Holy' },
          { ...href('1117/playable-specialization/26'), name: 'Arms' },
          { ...href('1100/playable-specialization/267'), name: 'Protection' },
        ],
      });
    if (url.pathname === '/data/wow/talent-tree/1100/playable-specialization/594')
      return json(tree('Holy', [node(2, 20, 'Second', 2, 2, { locked_by: [1] }), node(1, 10, 'First', 1, 2)]));
    if (url.pathname === '/data/wow/talent-tree/1100/playable-specialization/267')
      return json(
        tree('Protection', [
          node(3, 30, 'Left', 1, 7),
          node(4, 40, 'Right', 2, 10),
          node(5, 50, 'Parked', 63, 10),
          node(6, 60, 'Far', 7, 170),
        ]),
      );
    if (url.pathname.startsWith('/data/wow/media/spell/'))
      return json({ assets: [{ key: 'icon', value: 'https://render.worldofwarcraft.com/forever-us/icons/56/1.jpg' }] });
    return json({}, 404);
  };
  const result = await new BlizzardClient({ clientId: 'id', clientSecret: 'secret' }, fetcher).talentTrees('us', 'paladin');
  assert.equal(result.className, 'Paladin');
  assert.deepEqual(result.trees.map((entry) => entry.name), ['Holy', 'Protection']);
  assert.ok(!paths.some((path) => path.includes('/1117/')), 'other classes are never fetched');
  assert.ok(paths.every((path) => path.endsWith('?static-forever-us')));
  const [holy, protection] = result.trees;
  assert.deepEqual(holy.nodes.map((entry) => [entry.name, entry.row, entry.col]), [['First', 1, 2], ['Second', 2, 2]]);
  assert.deepEqual(holy.nodes[1].requires, [1]);
  assert.deepEqual(holy.nodes[0].ranks.map((rank) => rank.description), ['First 1', 'First 2']);
  assert.equal(holy.nodes[0].ranks[1].powerCost, undefined);
  assert.equal(holy.nodes[0].icon, 'https://render.worldofwarcraft.com/forever-us/icons/56/1.jpg');
  assert.deepEqual(protection.nodes.map((entry) => [entry.name, entry.row, entry.col]), [['Left', 1, 1], ['Right', 2, 4]]);
  await assert.rejects(
    new BlizzardClient({ clientId: 'id', clientSecret: 'secret' }, fetcher).talentTrees('us', 'Bard'),
    (error: { code?: string }) => error.code === 'TALENTS_NOT_FOUND',
  );
});

test('recipe icons skip unknown recipes but report an outage', async () => {
  let down = false;
  const fetcher: typeof fetch = async (input) => {
    const url = new URL(String(input));
    if (url.hostname === 'oauth.battle.net')
      return json({ access_token: 'test-token', expires_in: 3600 });
    if (down) return json({}, 503);
    if (url.pathname === '/data/wow/media/recipe/1353')
      return json({
        assets: [{ key: 'icon', value: 'https://render.worldofwarcraft.com/forever-us/icons/56/132538.jpg' }],
      });
    return json({}, 404);
  };
  const client = new BlizzardClient({ clientId: 'id', clientSecret: 'secret' }, fetcher);
  assert.deepEqual(await client.recipeIcons('us', [1353, 99999]), {
    icons: {
      1353: 'https://render.worldofwarcraft.com/forever-us/icons/56/132538.jpg',
    },
    incomplete: false,
  });
  down = true;
  assert.equal((await client.recipeIcons('us', [1353, 1356])).incomplete, true);
  await assert.rejects(client.recipeIcons('eu', [1356]));
});
