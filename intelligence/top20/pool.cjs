'use strict';
const { digest, rng } = require('../seeds.cjs');
const { createTeamSpace, signature } = require('../team-space.cjs');

// The first 20 groups of the December 4 Doubles watchlist, including both listed Garchomp forms.
// Each row holds the legal starting species, ability, attacking stat, moves and candidate items.
const rows = [
  ['Rillaboom','Grassy Surge','atk','Fake Out|Grassy Glide|Wood Hammer|High Horsepower','Miracle Seed|Assault Vest|Sitrus Berry|Choice Band'],
  ['Heatran','Flash Fire','spa','Heat Wave|Earth Power|Flash Cannon|Protect','Heatranite'],
  ['Sneasler','Unburden','atk','Close Combat|Dire Claw|Acrobatics|Protect','White Herb|Focus Sash|Grassy Seed'],
  ['Whimsicott','Prankster','spa','Tailwind|Moonblast|Energy Ball|Protect','Focus Sash|Mental Herb|Sitrus Berry|Fairy Feather'],
  ['Regidrago',"Dragon's Maw",'spa','Dragon Energy|Dragon Pulse|Earth Power|Protect','Dragon Fang|Choice Scarf|Life Orb|Choice Specs'],
  ['Regieleki','Transistor','spa','Electroweb|Thunderbolt|Volt Switch|Protect','Magnet|Focus Sash|Life Orb|Choice Specs'],
  ['Primarina','Liquid Voice','spa','Hyper Voice|Moonblast|Ice Beam|Protect','Mystic Water|Fairy Feather|Sitrus Berry|Life Orb'],
  ['Charizard','Blaze','spa','Heat Wave|Flamethrower|Solar Beam|Protect','Charizardite Y'],
  ['Froslass','Cursed Body','spa','Blizzard|Shadow Ball|Icy Wind|Protect','Froslassite'],
  ['Raichu','Lightning Rod','spa','Thunder|Thunderbolt|Focus Blast|Protect','Raichunite Y'],
  ['Garchomp','Rough Skin','atk','Earthquake|Dragon Claw|Rock Slide|Protect','Soft Sand|Yache Berry|Lum Berry|Life Orb'],
  ['Garchomp','Rough Skin','spa','Earth Power|Dragon Pulse|Flamethrower|Protect','Garchompite Z'],
  ['Basculegion','Adaptability','atk','Wave Crash|Last Respects|Aqua Jet|Protect','Mystic Water|Spell Tag|Choice Scarf|Life Orb'],
  ['Incineroar','Intimidate','atk','Fake Out|Flare Blitz|Darkest Lariat|Parting Shot','Sitrus Berry|Shuca Berry|Eject Button|Charcoal'],
  ['Gholdengo','Good as Gold','spa','Make It Rain|Shadow Ball|Thunderbolt|Protect','Metal Coat|Life Orb|Spell Tag|Choice Specs'],
  ['Farigiraf','Armor Tail','spa','Trick Room|Psychic|Hyper Voice|Protect','Sitrus Berry|Colbur Berry|Twisted Spoon|Mental Herb'],
  ['Indeedee-F','Psychic Surge','spa','Follow Me|Psychic|Helping Hand|Protect','Psychic Seed|Sitrus Berry|Rocky Helmet|Twisted Spoon'],
  ['Kingambit','Defiant','atk','Kowtow Cleave|Iron Head|Sucker Punch|Protect','Black Glasses|Metal Coat|Life Orb|Lum Berry'],
  ['Salamence','Intimidate','atk','Double-Edge|Dragon Claw|Tailwind|Protect','Salamencite'],
  ['Dondozo','Unaware','atk','Wave Crash|Heavy Slam|Earthquake|Protect','Leftovers|Sitrus Berry|Mystic Water|Rocky Helmet'],
  ['Floette-Eternal','Flower Veil','spa','Dazzling Gleam|Moonblast|Psychic|Protect','Floettite'],
];
const pool = rows.map(([species, ability, attack, moves, items]) =>
  ({ species, ability, attack, moves: moves.split('|'), items: items.split('|') }));
module.exports = { pool, ...createTeamSpace(pool), signature, digest, rng };
