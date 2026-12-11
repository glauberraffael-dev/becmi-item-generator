/**
 * Offline check: every possible magic item roll must resolve to a compendium
 * document, and the fallback mechanics must stay within sane RC values.
 * Run with: node tools/verify-compendium-lookup.mjs
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

import { MAGIC_ITEM_CATEGORIES, MAGIC_ITEM_SUBTABLES } from "../scripts/rc-treasure.mjs";
import { nameCandidates, findCompendiumItem } from "../scripts/compendium.mjs";
import { armorBaseAc, parseBonus, weaponProfile } from "../scripts/item-data.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(here, "../../becmi-foundry/data");
const readJson = (name) => JSON.parse(readFileSync(path.join(dataDir, name), "utf8"));

const equipment = readJson("equipment.json").map((doc, index) => ({ _id: `eq${index}`, name: doc.name, type: doc.type }));
const treasure = readJson("treasure.json").map((doc, index) => ({ _id: `tr${index}`, name: doc.name, type: doc.type }));

const packs = { "becmi.equipment": equipment, "becmi.treasure": treasure };
globalThis.game = {
  packs: {
    get(id) {
      if (!packs[id]) return undefined;
      return { collection: id, getIndex: async () => packs[id] };
    }
  }
};

const categoryName = (key) => MAGIC_ITEM_CATEGORIES.find((c) => c.key === key)?.name ?? key;

function rollsFor(key) {
  if (key === "armor") {
    const out = [];
    for (const size of MAGIC_ITEM_SUBTABLES.armorSizes) {
      for (const armor of MAGIC_ITEM_SUBTABLES.armorTypes) {
        for (const ac of MAGIC_ITEM_SUBTABLES.armorAc) {
          out.push({ key, name: categoryName(key), item: `${size.name} ${armor.name} ${ac.name}`, details: { size: size.name, armor: armor.name, ac: ac.name } });
        }
      }
    }
    return out;
  }
  if (key === "missiles") {
    return MAGIC_ITEM_SUBTABLES.missileGeneration.map((row) => ({ key, name: categoryName(key), item: row.name }));
  }
  const rows = MAGIC_ITEM_SUBTABLES[key] ?? [];
  return rows.map((row) => ({ key, name: categoryName(key), item: row.name }));
}

const keys = ["potions", "scrolls", "wands", "rings", "miscellaneous", "armor", "missiles", "swords", "miscWeapons"];
const misses = [];
let total = 0;

for (const key of keys) {
  for (const result of rollsFor(key)) {
    total += 1;
    const hit = await findCompendiumItem(result);
    if (!hit) misses.push({ key, item: result.item, candidates: nameCandidates(result) });
  }
}

const byKey = {};
for (const miss of misses) byKey[miss.key] = (byKey[miss.key] ?? 0) + 1;

console.log(`checked ${total} rolls, ${total - misses.length} resolved, ${misses.length} unresolved`);
for (const [key, count] of Object.entries(byKey)) console.log(`  ${key}: ${count}`);
for (const miss of misses.slice(0, 25)) console.log(`  MISS [${miss.key}] "${miss.item}" tried ${JSON.stringify(miss.candidates)}`);

const checks = [
  ["parseBonus +3", parseBonus("Sword, short +3"), 3],
  ["parseBonus vs", parseBonus("Sword, normal +1, +3 vs undead"), 1],
  ["parseBonus none", parseBonus("Bag of Holding"), 0],
  ["armorBaseAc chain", armorBaseAc("Chain mail"), 5],
  ["armorBaseAc chain&shield", armorBaseAc("Chain & shield"), 4],
  ["armorBaseAc shield", armorBaseAc("Shield"), -1],
  ["armorBaseAc plate", armorBaseAc("Plate mail"), 3],
  ["armorBaseAc plate&shield", armorBaseAc("Plate mail and shield"), 2],
  ["armorBaseAc suit", armorBaseAc("Suit armor"), 0],
  ["weapon damage short sword", weaponProfile("Sword, short +2").damage, "1d6"],
  ["weapon damage bow", weaponProfile("Bow, long +1").weaponType, "missile"],
  ["weapon damage crossbow heavy", weaponProfile("Crossbow, heavy +1").damage, "2d4"]
];
let failed = 0;
for (const [label, actual, expected] of checks) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed += 1;
  console.log(`${ok ? "ok  " : "FAIL"} ${label}: ${JSON.stringify(actual)} (expected ${JSON.stringify(expected)})`);
}

process.exitCode = misses.length || failed ? 1 : 0;
