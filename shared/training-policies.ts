import type { Goal } from './types';

export type Tools = Record<string, string>;

export interface BuildPolicy {
  core: Tools;
  goals: Record<Exclude<Goal, 'raids'>, Tools>;
  defer?: Tools;
  needsTalent?: Record<string, string>;
}

export interface ClassPolicy {
  core?: Tools;
  situational?: Tools;
  firstRankOnly?: string[];
  replacedBy?: Record<string, string>;
  builds: Record<string, BuildPolicy>;
}

const RESURRECT =
  'Unlock resurrection for your group. Rank 1 provides the ability; higher resurrection ranks can wait on a tight budget.';

const warriorShield: Tools = {
  'shield-block': 'Needs a shield; not part of a damage setup.',
  'shield-wall': 'Needs a shield; a tanking emergency tool.',
  revenge: 'Triggers from blocking, dodging, or parrying in a tanking stance.',
  taunt: 'A tanking tool; defer it unless you tank.',
  'challenging-shout': 'Area taunt for tanks.',
  'mocking-blow': 'A backup taunt; defer it for a damage plan.',
  'sunder-armor': 'Mostly a threat and group tool; defer ranks before your damage attacks.',
};
const paladinTank: Tools = {
  'righteous-fury': 'A threat tool for tanking; avoid it otherwise.',
  'seal-of-fury': 'Primarily supports tanking with a shield.',
  'hammer-of-the-righteous': 'A tanking attack, not a priority for this build.',
};
const hunterNiche: Tools = {
  'eagle-eye': 'Scouting only.',
  'eyes-of-the-beast': 'Novelty pet control.',
  'beast-lore': 'Information only.',
  'distracting-shot': 'Pulls threat toward you; rarely wanted.',
};
const rogueNiche: Tools = {
  'pick-pocket': 'Side income, not combat power.',
  'safe-fall': 'Convenience only.',
  'expose-armor': 'Competes with your damage finishers.',
};
const mageNiche: Tools = {
  'amplify-magic': 'Rarely used outside coordinated groups.',
  'slow-fall': 'Convenience only.',
  'polymorph-cow': 'Cosmetic variant of Polymorph.',
};
const warlockNiche: Tools = {
  'eye-of-kilrogg': 'Scouting only.',
  'sense-demons': 'Tracking only.',
  'detect-invisibility': 'Rarely needed.',
  'ritual-of-doom': 'Novelty summon.',
  'unending-breath': 'Underwater convenience.',
};
const druidFeralAttacks: Tools = {
  maul: 'A bear attack; low value without feral talents.',
  swipe: 'A bear attack; low value without feral talents.',
  claw: 'A cat attack; low value without feral talents.',
  rake: 'A cat attack; low value without feral talents.',
  shred: 'A cat attack; low value without feral talents.',
  rip: 'A cat finisher; low value without feral talents.',
  'ferocious-bite': 'A cat finisher; low value without feral talents.',
  ravage: 'A stealth attack for feral builds.',
  pounce: 'A stealth attack for feral builds.',
};

export const TRAINING_POLICIES: Record<string, ClassPolicy> = {
  Warrior: {
    core: {
      'heroic-strike': 'Your basic rage spender; keep a current rank.',
      'battle-shout': 'Attack power for you and your group.',
      bloodrage: 'Generates rage to open a fight.',
    },
    situational: {
      slam: 'Slow two-handed hit; worth more ranks with the Improved Slam talent.',
      'thunder-clap': 'Slows enemy attacks; mainly useful when enemies hit you for a while.',
      'demoralizing-shout': 'Reduces enemy attack power in longer or larger fights.',
      hamstring: 'Keeps runners and players in range.',
      disarm: 'Strong against weapon users only.',
    },
    builds: {
      Arms: {
        core: {
          rend: 'Steady bleed damage over longer fights.',
          charge: 'Opens the fight with rage and closes distance.',
          overpower: 'Cheap, hard-hitting answer to a dodge.',
          execute: 'Finishes low-health enemies.',
          'tactical-mastery': 'Keeps rage when you change stance.',
          whirlwind: 'Hits up to four nearby enemies with your weapon.',
          slam: 'Heavy weapon hit between your swings.',
        },
        needsTalent: { slam: 'Improved Slam' },
        goals: {
          leveling: { 'victory-rush': 'Heals you after each kill, cutting downtime.', hamstring: 'Stops enemies from fleeing into more enemies.' },
          dungeons: { cleave: 'Adds damage on packs.', 'demoralizing-shout': 'Reduces damage on your tank.' },
          pvp: { hamstring: 'Keeps opponents in reach.', intercept: 'Second gap closer.', pummel: 'Interrupts casters.', 'intimidating-shout': 'Area fear to reset a fight.', 'berserker-rage': 'Fear protection.' },
        },
        defer: warriorShield,
      },
      Fury: {
        core: {
          execute: 'Finishes low-health enemies.',
          'berserker-stance': 'Unlocks your main damage stance.',
          whirlwind: 'Strong attack once available.',
          'berserker-rage': 'Extra rage and fear protection.',
        },
        goals: {
          leveling: { 'victory-rush': 'Heals you after each kill, cutting downtime.', charge: 'Opens the fight with rage.' },
          dungeons: { cleave: 'Adds damage on packs.' },
          pvp: { hamstring: 'Keeps opponents in reach.', intercept: 'Gap closer in your main stance.', pummel: 'Interrupts casters.', 'intimidating-shout': 'Area fear to reset a fight.' },
        },
        defer: warriorShield,
      },
      Protection: {
        core: {
          'defensive-stance': 'Less damage taken and more threat.',
          'sunder-armor': 'Threat and armor reduction on your target.',
          revenge: 'Cheap threat after blocking, dodging, or parrying.',
          'shield-block': 'Blocks and enables Revenge.',
          'shield-bash': 'Interrupts casters while using a shield.',
          'thunder-clap': 'Slows attacks and helps hold packs.',
          rend: 'Steady bleed damage over longer fights.',
        },
        goals: {
          leveling: { charge: 'Opens the fight with rage.', 'victory-rush': 'Heals you after each kill.' },
          dungeons: { taunt: 'Recovers enemies attacking your group.', 'demoralizing-shout': 'Reduces incoming damage.', 'shield-wall': 'Emergency survival.', 'mocking-blow': 'Backup taunt.' },
          pvp: { hamstring: 'Keeps opponents in reach.', disarm: 'Weakens weapon users.', 'shield-wall': 'Survive a burst.' },
        },
        defer: { slam: 'A two-handed damage attack.', recklessness: 'Raises damage you take.', overpower: 'Needs a different stance than your tanking one.' },
      },
    },
  },
  Paladin: {
    situational: {
      purify: 'Useful until Cleanse replaces it. Check your learned spells before buying redundant cleansing training.',
      consecration: 'Useful against groups, but mana intensive; not a required single-target purchase.',
      exorcism: 'Useful against undead and demons; train according to the enemies you actually fight.',
      'turn-undead': 'Control for undead encounters.',
      'devotion-aura': 'Armor support is useful across builds; aura ranks depend on what your group needs.',
      'concentration-aura': 'Useful when incoming hits disrupt your healing casts.',
      'blessing-of-might': 'Useful for melee allies or your own weapon attacks; choose according to your playstyle and available blessings.',
      redemption: 'Resurrection matters in groups, but later ranks are less urgent than your combat tools. Check the class quest.',
      'holy-strike': 'Useful when dealing damage, but lower priority if your current goal is healing a group.',
      'seal-of-righteousness': 'Useful for personal damage; lower priority when focusing on group healing.',
      judgement: 'Useful seal utility, but not every situation requires it first.',
      'seal-of-the-crusader': 'Specialized offensive setup.',
    },
    firstRankOnly: ['redemption'],
    replacedBy: { purify: 'cleanse' },
    builds: {
      Holy: {
        core: {
          'holy-light': 'Main larger heal for keeping yourself or allies alive. Keep a current rank available; lower ranks may still be useful.',
          'flash-of-light': 'Fast heal for smaller damage or an urgent cast; complements Holy Light rather than replacing it.',
          'blessing-of-wisdom': 'Mana regeneration supports your healing and reduces downtime.',
          'lay-on-hands': 'Emergency healing; learn the ability before buying niche damage upgrades.',
          'divine-protection': 'An emergency window to survive and heal. You cannot keep attacking while protected.',
          purify: 'Removes poisons and diseases from yourself or allies.',
          cleanse: 'Adds magic removal to your cleansing toolkit once eligible.',
        },
        goals: {
          leveling: {
            'seal-of-righteousness': 'Holy still needs damage while questing alone; this seal supports your melee attacks.',
            'holy-strike': 'Your direct melee attack remains useful when leveling with Holy talents.',
            judgement: 'Use your active seal offensively while questing; this ability is useful across talent branches.',
          },
          dungeons: {
            redemption: `${RESURRECT} Check its class quest.`,
            'blessing-of-kings': 'A useful group buff, even though it is listed in the Protection spell tab.',
          },
          pvp: {
            'hammer-of-justice': 'Stunning an opponent creates a window to heal or protect an ally.',
            'blessing-of-freedom': 'Movement utility helps you or an ally escape roots and slows.',
            'blessing-of-protection': 'Physical protection can save an ally; its restrictions matter when choosing a target.',
          },
        },
        defer: { ...paladinTank, 'seal-of-the-crusader': 'Specialized offensive setup; defer extra ranks before your core healing and mana tools.' },
      },
      Protection: {
        core: {
          'devotion-aura': 'Armor for you and your group.',
          'seal-of-fury': 'Holy damage, plus a small absorb while using a shield.',
          consecration: 'Holds several enemies at once.',
          judgement: 'Releases your seal on the target.',
          'hammer-of-the-righteous': 'Hits several nearby enemies.',
          'holy-strike': 'Your direct instant melee attack.',
          'holy-light': 'Self-healing between and during fights.',
        },
        goals: {
          leveling: { 'retribution-aura': 'Damages every enemy hitting you.', 'divine-protection': 'Emergency survival.', 'blessing-of-wisdom': 'Keeps mana for your attacks.' },
          dungeons: { 'righteous-fury': 'Threat for holding enemies.', 'hammer-of-justice': 'Stun to control a pull.', 'blessing-of-kings': 'Useful group buff.', redemption: `${RESURRECT} Check its class quest.` },
          pvp: { 'hammer-of-justice': 'Stun to control a fight.', 'blessing-of-freedom': 'Escapes roots and slows.', 'divine-shield': 'Full immunity window.', 'blessing-of-protection': 'Protects an ally from physical damage.' },
        },
        defer: { 'seal-of-the-crusader': 'An offensive setup, not a tanking priority.', 'greater-blessing-of-might': 'Raid convenience.' },
      },
      Retribution: {
        core: {
          judgement: 'Releases your seal as extra damage.',
          'seal-of-righteousness': 'Adds Holy damage to your weapon swings.',
          'holy-strike': 'Your direct instant melee attack.',
          'blessing-of-might': 'Attack power for your weapon hits.',
          'retribution-aura': 'Damages enemies that hit you.',
          'holy-light': 'Self-healing between fights.',
          'hammer-of-wrath': 'Finishes low-health enemies once available.',
        },
        goals: {
          leveling: { 'divine-protection': 'Emergency survival while questing alone.', 'lay-on-hands': 'Emergency heal.' },
          dungeons: { consecration: 'Damage on packs when mana allows.', 'blessing-of-kings': 'Useful group buff.', redemption: `${RESURRECT} Check its class quest.`, purify: 'Removes poisons and diseases.', cleanse: 'Removes magic effects too.' },
          pvp: { 'hammer-of-justice': 'Stun to land your burst.', 'blessing-of-freedom': 'Escapes roots and slows.', 'divine-shield': 'Full immunity window.', purify: 'Removes poisons and diseases.', cleanse: 'Removes magic effects too.' },
        },
        defer: { ...paladinTank, 'concentration-aura': 'Protects long casts; low value in melee.' },
      },
    },
  },
  Hunter: {
    core: {
      'aspect-of-the-hawk': 'Ranged attack power; your default aspect.',
      'hunter-s-mark': 'Raises ranged damage against the target.',
      'serpent-sting': 'Steady damage over time.',
      'mend-pet': 'Keeps your pet alive.',
    },
    situational: {
      'aspect-of-the-monkey': 'Useful when enemies are hitting you in melee.',
      'scorpid-sting': 'Replaces your damage sting; use it only when mitigation matters.',
      'aspect-of-the-pack': 'Group travel.',
    },
    builds: {
      'Beast Mastery': {
        core: {
          'arcane-shot': 'Instant ranged damage.',
          'aimed-shot': 'Heavy ranged hit once available.',
          'call-pet': 'Your pet is the center of this build.',
          'revive-pet': 'Recover a fallen pet.',
          'feed-pet': 'Keeps the pet happy and effective.',
          'tame-beast': 'Needed to choose your pet. Check the class quest.',
          'beast-training': 'Teaches your pet its abilities.',
        },
        goals: {
          leveling: { 'concussive-shot': 'Keeps enemies at range.', 'aspect-of-the-cheetah': 'Faster travel.', 'feign-death': 'Escapes a bad pull.' },
          dungeons: { 'multi-shot': 'Damage on packs.', 'freezing-trap': 'Crowd control.', 'feign-death': 'Drops threat.' },
          pvp: { 'concussive-shot': 'Slows opponents.', 'wing-clip': 'Escapes melee.', 'freezing-trap': 'Removes one opponent for a while.', 'scare-beast': 'Answers druid forms and pets.' },
        },
        defer: { ...hunterNiche, 'raptor-strike': 'A melee attack; keep ranks behind your ranged tools.' },
      },
      Marksmanship: {
        core: {
          'arcane-shot': 'Instant ranged damage.',
          'aimed-shot': 'Your heavy opener.',
          'multi-shot': 'Strong damage on one or more targets.',
          'rapid-fire': 'Attack speed burst.',
        },
        goals: {
          leveling: { 'concussive-shot': 'Keeps enemies at range.', 'aspect-of-the-cheetah': 'Faster travel.', 'feign-death': 'Escapes a bad pull.' },
          dungeons: { 'freezing-trap': 'Crowd control.', 'feign-death': 'Drops threat.', 'tranquilizing-shot': 'Removes enemy frenzy effects.' },
          pvp: { 'concussive-shot': 'Slows opponents.', 'wing-clip': 'Escapes melee.', 'viper-sting': 'Drains mana from casters.', 'freezing-trap': 'Removes one opponent for a while.' },
        },
        defer: { ...hunterNiche, 'raptor-strike': 'A melee attack; keep ranks behind your ranged tools.' },
      },
      Survival: {
        core: {
          'raptor-strike': 'Your main melee attack.',
          'mongoose-bite': 'Strong answer after a dodge.',
          'wing-clip': 'Controls enemies in melee range.',
          'immolation-trap': 'Reliable trap damage.',
          'freezing-trap': 'Crowd control.',
          lacerate: 'Bleed damage in melee.',
          'arcane-shot': 'Instant ranged damage.',
          'aspect-of-the-beast': 'Melee attack power; your aspect for fighting up close.',
        },
        goals: {
          leveling: { 'aspect-of-the-monkey': 'Dodge while fighting in melee.', 'feign-death': 'Escapes a bad pull.' },
          dungeons: { 'explosive-trap': 'Damage on packs.', 'multi-shot': 'Damage on packs.', 'feign-death': 'Drops threat and allows traps.' },
          pvp: { 'concussive-shot': 'Slows opponents.', 'frost-trap': 'Area slow.', 'feign-death': 'Breaks targeting.', flare: 'Reveals stealth.' },
        },
        defer: hunterNiche,
      },
    },
  },
  Rogue: {
    core: {
      'sinister-strike': 'Reliable combo-point builder.',
      eviscerate: 'Main damage finisher.',
      shank: 'Hits and gives energy back.',
      'slice-and-dice': 'Attack speed finisher for longer fights.',
      stealth: 'Opens fights and avoids them.',
      evasion: 'Survives melee enemies.',
      kick: 'Interrupts casters.',
    },
    situational: {
      'disarm-trap': 'Only where traps appear.',
      'detect-traps': 'Only where traps appear.',
      distract: 'Helps stealth routes.',
      'pick-lock': 'Opens locked chests and doors; useful but not combat power.',
    },
    replacedBy: {
      'instant-poison': 'instant-poison-ii', 'instant-poison-ii': 'instant-poison-iii', 'instant-poison-iii': 'instant-poison-iv',
      'instant-poison-iv': 'instant-poison-v', 'instant-poison-v': 'instant-poison-vi',
      'deadly-poison': 'deadly-poison-ii', 'deadly-poison-ii': 'deadly-poison-iii', 'deadly-poison-iii': 'deadly-poison-iv', 'deadly-poison-iv': 'deadly-poison-v',
      'crippling-poison': 'crippling-poison-ii',
    },
    builds: Object.fromEntries(
      (
        [
          ['Assassination', {
            poisons: 'Unlocks poisons. Check the class quest.',
            backstab: 'Heavy dagger attack from behind.',
            ambush: 'Dagger opener from stealth.',
            garrote: 'Bleed opener that works with any weapon.',
            rupture: 'Bleed finisher.',
          }],
          ['Combat', {
            poisons: 'Unlocks poisons. Check the class quest.',
            sprint: 'Reaches or escapes enemies.',
            gouge: 'Short control while energy returns.',
          }],
          ['Subtlety', {
            poisons: 'Unlocks poisons. Check the class quest.',
            backstab: 'Heavy dagger attack from behind.',
            ambush: 'Dagger opener from stealth.',
            vanish: 'Resets a fight or repeats an opener.',
            'cheap-shot': 'Stun opener.',
            sap: 'Control before a fight starts.',
            garrote: 'Bleed opener that works with any weapon.',
            rupture: 'Bleed finisher.',
          }],
        ] as [string, Tools][]
      ).map(([name, core]) => [name, {
        core: {
          ...core,
          ...Object.fromEntries(['instant-poison', 'instant-poison-ii', 'instant-poison-iii', 'instant-poison-iv', 'instant-poison-v', 'instant-poison-vi']
            .map((key) => [key, 'Direct weapon damage; keep the newest version you can use.'])),
        },
        goals: {
          leveling: { gouge: 'Short control to recover energy or bandage.', sprint: 'Escapes or catches runners.' },
          dungeons: { sap: 'Removes one enemy before the pull.', feint: 'Lowers your threat.', vanish: 'Drops threat.' },
          pvp: {
            'cheap-shot': 'Stun opener.', 'kidney-shot': 'Stun finisher.', gouge: 'Short control.', blind: 'Removes one opponent for a while.',
            vanish: 'Resets a fight.', sprint: 'Closes distance.',
            'crippling-poison': 'Slows opponents.', 'crippling-poison-ii': 'Stronger slow.',
          },
        },
        defer: rogueNiche,
      } satisfies BuildPolicy]),
    ),
  },
  Priest: {
    core: {
      'power-word-fortitude': 'Stamina for you and your group.',
      'inner-fire': 'Armor while questing or under attack.',
      'power-word-shield': 'Absorbs damage and protects casts.',
      'desperate-prayer': 'Racial instant self-heal.',
    },
    situational: {
      'shackle-undead': 'Control for undead encounters.',
      'mind-control': 'Strong but situational against humanoids.',
      levitate: 'Convenience only.',
      'mind-vision': 'Scouting only.',
      'fear-ward': 'Racial fear protection; excellent where fears appear.',
      'elune-s-grace': 'Racial defensive tool.',
    },
    firstRankOnly: ['resurrection'],
    replacedBy: { 'cure-disease': 'abolish-disease', 'lesser-heal': 'heal', heal: 'greater-heal' },
    builds: {
      Discipline: {
        core: {
          renew: 'Efficient healing over time.',
          'flash-heal': 'Fast heal for urgent damage.',
          'lesser-heal': 'Your early direct heal.',
          heal: 'Larger efficient heal.',
          'greater-heal': 'Largest direct heal.',
          'dispel-magic': 'Removes magic effects.',
          'divine-spirit': 'Spirit for mana regeneration.',
          'contingency-plan': 'Racial protection for a vulnerable ally.',
          'divine-grace': 'Racial emergency heal for an ally.',
        },
        goals: {
          leveling: { smite: 'Direct damage while questing alone.', 'shadow-word-pain': 'Efficient damage over time.', 'mind-blast': 'Strong direct damage.' },
          dungeons: { resurrection: RESURRECT, fade: 'Lowers your threat.', 'prayer-of-healing': 'Group healing.', 'cure-disease': 'Removes diseases.', 'abolish-disease': 'Removes diseases over time.' },
          pvp: { 'psychic-scream': 'Escapes melee.', 'mana-burn': 'Drains casters.', fade: 'Utility under pressure.' },
        },
        defer: { 'mind-soothe': 'Pull utility only.' },
      },
      Holy: {
        core: {
          renew: 'Efficient healing over time.',
          'flash-heal': 'Fast heal for urgent damage.',
          'lesser-heal': 'Your early direct heal.',
          heal: 'Larger efficient heal.',
          'greater-heal': 'Largest direct heal.',
          'dispel-magic': 'Removes magic effects.',
          'contingency-plan': 'Racial protection for a vulnerable ally.',
          'divine-grace': 'Racial emergency heal for an ally.',
        },
        goals: {
          leveling: { smite: 'Direct damage supported by Holy talents.', 'holy-fire': 'Strong opener.', 'shadow-word-pain': 'Efficient damage over time.' },
          dungeons: { 'prayer-of-healing': 'Group healing.', resurrection: RESURRECT, fade: 'Lowers your threat.', 'cure-disease': 'Removes diseases.', 'abolish-disease': 'Removes diseases over time.' },
          pvp: { 'psychic-scream': 'Escapes melee.', chastise: 'Racial immobilize against humanoids.', fade: 'Utility under pressure.' },
        },
        defer: { 'mind-soothe': 'Pull utility only.', 'mana-burn': 'Not a healing tool.' },
      },
      'Shadow Magic': {
        core: {
          'shadow-word-pain': 'Your main damage over time.',
          'mind-blast': 'Strong direct damage.',
          'devouring-plague': 'Racial damage that also heals you.',
          'touch-of-weakness': 'Racial melee deterrent.',
          'hex-of-weakness': 'Racial weakening curse.',
          shadowguard: 'Racial damage when you are hit.',
        },
        goals: {
          leveling: { renew: 'Self-healing between fights.', smite: 'Fills in before stronger Shadow tools.', 'psychic-scream': 'Escapes a bad pull.' },
          dungeons: { fade: 'Lowers your threat.', 'shadow-word-death': 'Finisher; it hurts you if the target survives.', resurrection: RESURRECT, 'dispel-magic': 'Removes magic effects.' },
          pvp: { 'psychic-scream': 'Area fear.', 'shadow-word-death': 'Finisher; it hurts you if the target survives.', 'dispel-magic': 'Strips buffs and control.', 'mana-burn': 'Drains casters.' },
        },
        defer: { 'prayer-of-healing': 'Expensive group heal outside this role.', lightwell: 'A healing-role tool.', 'holy-fire': 'Holy damage does not benefit from Shadow talents.' },
      },
    },
  },
  Shaman: {
    core: {
      'lightning-shield': 'Damages enemies that hit you.',
      'earth-shock': 'Instant damage that interrupts casting.',
      'healing-wave': 'Your main heal.',
      'call-of-the-elements': 'Places several totems at once.',
      reincarnation: 'Self-resurrection.',
    },
    situational: {
      'totemic-recall': 'Recovers some mana from placed totems.',
      'water-breathing': 'Convenience only.',
      'water-walking': 'Convenience only.',
      'tremor-totem': 'Essential only where fear, charm, or sleep appear.',
      'searing-totem': 'Steady extra damage in stationary fights.',
      'rockbiter-weapon': 'Melee weapon enhancement.',
    },
    firstRankOnly: ['ancestral-spirit'],
    builds: {
      'Elemental Combat': {
        core: {
          'lightning-bolt': 'Your main ranged spell.',
          'flame-shock': 'Damage over time.',
          'chain-lightning': 'Damage on several enemies.',
          'lesser-healing-wave': 'Fast self-heal.',
          'mana-spring-totem': 'Mana regeneration.',
          'searing-totem': 'Extra damage while you cast.',
          'magma-totem': 'Area damage; replaces Searing Totem against groups.',
        },
        goals: {
          leveling: { 'ghost-wolf': 'Faster travel.' },
          dungeons: { 'ancestral-spirit': RESURRECT, purge: 'Removes enemy buffs.', 'tremor-totem': 'Counters fear effects.' },
          pvp: { 'frost-shock': 'Slows opponents.', 'grounding-totem': 'Absorbs a hostile spell.', purge: 'Strips buffs.', 'earthbind-totem': 'Area slow.' },
        },
        defer: { 'frostbrand-weapon': 'A melee enhancement.', 'windfury-weapon': 'A melee enhancement.' },
      },
      Enhancement: {
        core: {
          'rockbiter-weapon': 'Melee damage until Windfury is available.',
          'windfury-weapon': 'Extra attacks for your weapon.',
          'flame-shock': 'Damage over time.',
          'strength-of-earth-totem': 'Strength for melee damage.',
          'lightning-bolt': 'Pulls from range; with Maelstrom Weapon, cast it at five charges.',
          'windfury-totem': 'Extra attacks; it adds to your own Windfury Weapon.',
          'lesser-healing-wave': 'Fast self-heal.',
        },
        goals: {
          leveling: { 'ghost-wolf': 'Faster travel.', 'searing-totem': 'Extra damage in stationary fights.' },
          dungeons: { 'grace-of-air-totem': 'Agility for allies.', 'mana-spring-totem': 'Mana for allies.', 'ancestral-spirit': RESURRECT },
          pvp: { 'frost-shock': 'Slows opponents.', purge: 'Strips buffs.', 'grounding-totem': 'Absorbs a hostile spell.', 'earthbind-totem': 'Area slow.' },
        },
        defer: { 'chain-lightning': 'A caster spell for Elemental builds.' },
      },
      Restoration: {
        core: {
          'lesser-healing-wave': 'Fast heal for urgent damage.',
          'chain-heal': 'Heals several allies.',
          'mana-spring-totem': 'Mana regeneration.',
          'healing-stream-totem': 'Passive group healing.',
        },
        goals: {
          leveling: { 'lightning-bolt': 'Ranged damage while questing alone.', 'flame-shock': 'Damage over time.', 'ghost-wolf': 'Faster travel.' },
          dungeons: { 'ancestral-spirit': RESURRECT, 'cure-poison': 'Removes poison.', 'cure-disease': 'Removes disease.', 'tremor-totem': 'Counters fear effects.' },
          pvp: { 'grounding-totem': 'Absorbs a hostile spell.', purge: 'Strips buffs.', 'earthbind-totem': 'Area slow.', 'frost-shock': 'Slows opponents.', 'ghost-wolf': 'Escapes pressure.' },
        },
        defer: { 'windfury-weapon': 'A melee enhancement.', 'frostbrand-weapon': 'A melee enhancement.', 'magma-totem': 'Area damage, not a healing priority.' },
      },
    },
  },
  Mage: {
    core: {
      'arcane-intellect': 'More mana and intellect.',
      'conjure-water': 'Free mana recovery.',
      'frost-nova': 'Roots enemies so you can step away.',
      'frost-armor': 'Early armor and melee slow.',
      'ice-armor': 'Replaces Frost Armor.',
      evocation: 'Recovers mana in long fights.',
      blink: 'Escapes danger.',
    },
    situational: {
      'mage-armor': 'Mana regeneration when nothing is hitting you.',
      'fire-ward': 'Only against fire damage.',
      'frost-ward': 'Only against frost damage.',
      'dampen-magic': 'Reduces magic damage and healing taken.',
      'conjure-mana-agate': 'Spare mana for longer fights.',
      'conjure-mana-jade': 'Spare mana for longer fights.',
      'conjure-mana-citrine': 'Spare mana for longer fights.',
      'conjure-mana-ruby': 'Spare mana for longer fights.',
    },
    replacedBy: { 'frost-armor': 'ice-armor' },
    builds: Object.fromEntries(
      (
        [
          ['Arcane', { 'arcane-missiles': 'Arcane damage; strongest when Missile Barrage triggers.', 'fire-blast': 'Instant damage.', 'arcane-explosion': 'Instant area damage.', frostbolt: 'Damage with a slow to keep enemies away.' }, { 'arcane-explosion': 'Instant area damage.' }, { 'felfire': 'A Fire spell outside this build.' }],
          ['Fire', { fireball: 'Your main damage spell.', 'fire-blast': 'Instant damage.', scorch: 'Fast Fire damage.' }, { flamestrike: 'Area damage on packs.' }, { 'frost-ward': 'Only against frost damage.' }],
          ['Frost', { frostbolt: 'Damage with a slow; your main spell.', 'cone-of-cold': 'Instant area damage and slow.', 'fire-blast': 'Instant finisher.' }, { blizzard: 'Area damage and control on packs.' }, { scorch: 'Fire filler that Frost talents do not support.', flamestrike: 'Fire area damage outside this build.' }],
        ] as [string, Tools, Tools, Tools][]
      ).map(([name, core, area, defer]) => [name, {
        core,
        goals: {
          leveling: { 'conjure-food': 'Free health recovery.', polymorph: 'Handles an extra enemy.' },
          dungeons: { ...area, polymorph: 'Crowd control.', counterspell: 'Interrupts casters.', 'remove-lesser-curse': 'Removes curses.', 'arcane-brilliance': 'Group intellect buff.' },
          pvp: { polymorph: 'Removes one opponent for a while.', counterspell: 'Interrupts casters.', 'remove-lesser-curse': 'Removes curses.', 'mana-shield': 'Absorbs physical pressure.' },
        },
        defer: { ...mageNiche, ...defer },
      } satisfies BuildPolicy]),
    ),
  },
  Warlock: {
    core: {
      'shadow-bolt': 'Your main direct spell.',
      corruption: 'Efficient damage over time.',
      'life-tap': 'Turns health into mana.',
      'demon-skin': 'Early armor and regeneration.',
      'demon-armor': 'Replaces Demon Skin.',
      'create-healthstone': 'Emergency healing.',
    },
    situational: {
      banish: 'Control for demons and elementals.',
      'subjugate-demon': 'Only against demons.',
      'ritual-of-summoning': 'Group travel.',
      'create-firestone': 'Melee enhancement; compare with your wand or weapon.',
      'create-spellstone': 'Situational caster item.',
      'shadow-ward': 'Only against shadow damage.',
      fear: 'Strong control that can pull extra enemies.',
      'searing-pain': 'Causes high threat; it pays off with the Demonic Brand talent.',
    },
    replacedBy: { 'demon-skin': 'demon-armor' },
    builds: Object.fromEntries(
      (
        [
          ['Affliction', { 'bane-of-agony': 'Long damage over time.', 'drain-life': 'Damage that heals you.', 'drain-soul': 'Soul shards from kills.' }],
          ['Demonology', { 'summon-imp': 'Early demon companion.', 'summon-voidwalker': 'Demon that protects you. Check the class quest.', 'health-funnel': 'Keeps your demon alive.', 'bane-of-agony': 'Long damage over time.', immolate: 'Direct and periodic Fire damage.', 'searing-pain': 'Marks the target with Demonic Brand so your demon hits it harder.' }],
          ['Destruction', { immolate: 'Direct and periodic Fire damage.', 'bane-of-agony': 'Long damage over time.' }],
        ] as [string, Tools][]
      ).map(([name, core]) => [name, {
        core,
        goals: {
          leveling: { 'summon-voidwalker': 'Holds enemies while you cast. Check the class quest.', 'drain-soul': 'Soul shards from kills.', fear: 'Handles an extra enemy; watch for nearby packs.' },
          dungeons: { 'create-soulstone': 'Insurance against a wipe.', 'curse-of-the-elements': 'Raises magic damage taken by the target.', 'rain-of-fire': 'Area damage on packs.' },
          pvp: { fear: 'Core control.', 'howl-of-terror': 'Area fear.', 'death-coil': 'Instant control and healing.', 'curse-of-tongues': 'Slows enemy casting.', 'summon-felhunter': 'Demon for fighting casters. Check the class quest.' },
        },
        defer: warlockNiche,
        needsTalent: { 'searing-pain': 'Demonic Brand' },
      } satisfies BuildPolicy]),
    ),
  },
  Druid: {
    core: {
      'mark-of-the-wild': 'Broad buff for you and your group.',
      rejuvenation: 'Efficient healing over time.',
    },
    situational: {
      'soothe-animal': 'Pull utility only.',
      hibernate: 'Control for beasts and dragonkin.',
      'aquatic-form': 'Underwater travel. Check the class quest.',
      'travel-form': 'Faster outdoor travel.',
      'teleport-moonglade': 'Travel for class training and quests.',
      'track-humanoids': 'Tracking only.',
      'feline-grace': 'Convenience only.',
    },
    firstRankOnly: ['revive'],
    replacedBy: { 'bear-form': 'dire-bear-form', 'cure-poison': 'abolish-poison' },
    builds: {
      Balance: {
        core: {
          wrath: 'Fast direct damage.',
          moonfire: 'Instant and periodic damage.',
          starfire: 'Heavy direct damage.',
          'entangling-roots': 'Keeps an enemy away.',
          'healing-touch': 'Self-healing between fights.',
          'omen-of-clarity': 'Chance for free casts.',
        },
        goals: {
          leveling: { thorns: 'Damages attackers.', 'travel-form': 'Faster outdoor travel.' },
          dungeons: { hurricane: 'Area damage.', 'faerie-fire': 'Reduces enemy armor.', innervate: 'Mana for you or a healer.', 'remove-curse': 'Removes curses.', rebirth: 'Combat resurrection.' },
          pvp: { barkskin: 'Reduces damage and protects casts.', 'nature-s-grasp': 'Roots melee attackers.', 'faerie-fire': 'Prevents stealth.', 'travel-form': 'Escapes pressure.' },
        },
        defer: druidFeralAttacks,
      },
      'Feral Combat': {
        core: {
          'bear-form': 'Your tanking form. Check the class quest.',
          'dire-bear-form': 'Replaces Bear Form.',
          maul: 'Main bear attack.',
          'cat-form': 'Your damage form.',
          claw: 'Combo builder.',
          rake: 'Bleed damage.',
          shred: 'Heavy attack from behind.',
          rip: 'Bleed finisher.',
          'ferocious-bite': 'Direct damage finisher.',
          'faerie-fire': 'Reduces enemy armor.',
          'omen-of-clarity': 'Chance for free abilities.',
        },
        goals: {
          leveling: { prowl: 'Opens or avoids fights.', thorns: 'Damages attackers.', 'healing-touch': 'Self-healing between fights.' },
          dungeons: { growl: 'Taunt while tanking.', swipe: 'Threat on several enemies.', 'demoralizing-roar': 'Reduces incoming damage.', enrage: 'Rage to start a pull.', bash: 'Stun.', 'frenzied-regeneration': 'Emergency survival.', thorns: 'Threat and damage while tanking.' },
          pvp: { prowl: 'Choose your fights.', pounce: 'Stun opener.', bash: 'Stun.', dash: 'Reaches or escapes opponents.', 'travel-form': 'Escapes pressure.', barkskin: 'Reduces damage.' },
        },
        defer: { starfire: 'A caster spell outside your forms.', hurricane: 'A caster spell outside your forms.', tranquility: 'A healing-role spell.' },
      },
      Restoration: {
        core: {
          'healing-touch': 'Large direct heal.',
          regrowth: 'Direct heal plus healing over time.',
          'cure-poison': 'Removes poison.',
          'abolish-poison': 'Removes poison over time.',
          'remove-curse': 'Removes curses.',
        },
        goals: {
          leveling: { wrath: 'Direct damage while questing alone.', moonfire: 'Instant and periodic damage.', thorns: 'Damages attackers.', 'entangling-roots': 'Keeps an enemy away.' },
          dungeons: { innervate: 'Mana for long fights.', rebirth: 'Combat resurrection.', tranquility: 'Emergency group healing.', revive: RESURRECT, 'gift-of-the-wild': 'Group version of your buff.' },
          pvp: { barkskin: 'Reduces damage and protects casts.', 'nature-s-grasp': 'Roots melee attackers.', 'entangling-roots': 'Keeps an enemy away.', 'travel-form': 'Escapes pressure.' },
        },
        defer: { ...druidFeralAttacks, starfire: 'A slow damage spell outside this role.', hurricane: 'Area damage outside this role.' },
      },
    },
  },
};
