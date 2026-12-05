'use strict';
// Entirely synthetic rosters. Showdown calls the Champions point field "evs".
function set(species, item, ability, nature, evs, moves) {
  return { species, item, ability, nature, evs, moves, level: 50 };
}

function teams() {
  return {
    p1: [
      set('Charizard', 'Charizardite Y', 'Blaze', 'Timid', { hp: 2, spa: 32, spe: 32 },
        ['Heat Wave', 'Air Slash', 'Solar Beam', 'Protect']),
      set('Garchomp', 'Soft Sand', 'Rough Skin', 'Jolly', { hp: 2, atk: 32, spe: 32 },
        ['Earthquake', 'Dragon Claw', 'Rock Slide', 'Protect']),
      set('Sneasler', 'White Herb', 'Unburden', 'Jolly', { hp: 2, atk: 32, spe: 32 },
        ['Close Combat', 'Poison Jab', 'Acrobatics', 'Protect']),
      set('Rillaboom', 'Miracle Seed', 'Grassy Surge', 'Adamant', { hp: 32, atk: 32, spe: 2 },
        ['Fake Out', 'Grassy Glide', 'Wood Hammer', 'Protect']),
      set('Whimsicott', 'Focus Sash', 'Prankster', 'Timid', { hp: 2, spa: 32, spe: 32 },
        ['Tailwind', 'Moonblast', 'Energy Ball', 'Protect']),
      set('Farigiraf', 'Sitrus Berry', 'Armor Tail', 'Quiet', { hp: 32, spa: 32, def: 2 },
        ['Trick Room', 'Psychic', 'Hyper Voice', 'Protect']),
    ],
    p2: [
      set('Tyranitar', 'Hard Stone', 'Sand Stream', 'Adamant', { hp: 32, atk: 32, spd: 2 },
        ['Rock Slide', 'Crunch', 'Rock Tomb', 'Protect']),
      set('Pelipper', 'Mystic Water', 'Drizzle', 'Modest', { hp: 32, spa: 32, spe: 2 },
        ['Surf', 'Hurricane', 'Tailwind', 'Protect']),
      set('Gengar', 'Focus Sash', 'Cursed Body', 'Timid', { hp: 2, spa: 32, spe: 32 },
        ['Shadow Ball', 'Sludge Bomb', 'Thunderbolt', 'Protect']),
      set('Metagross', 'Metal Coat', 'Clear Body', 'Adamant', { hp: 32, atk: 32, spe: 2 },
        ['Iron Head', 'Bullet Punch', 'Zen Headbutt', 'Protect']),
      set('Heatran', 'Shuca Berry', 'Flash Fire', 'Modest', { hp: 32, spa: 32, def: 2 },
        ['Flamethrower', 'Earth Power', 'Flash Cannon', 'Protect']),
      set('Rotom-Wash', 'Sitrus Berry', 'Levitate', 'Modest', { hp: 32, spa: 32, spe: 2 },
        ['Hydro Pump', 'Thunderbolt', 'Will-O-Wisp', 'Protect']),
    ],
  };
}
module.exports = { teams };
