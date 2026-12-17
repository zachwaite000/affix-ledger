#!/usr/bin/env node
/**
 * Downloads the PoE2 game data exports published by the RePoE project and slims them
 * down to the fields the evaluator needs, writing public/data/poe2-data.json.
 *
 * Usage:
 *   npm run data                 # download from https://repoe-fork.github.io/poe2/
 *   npm run data -- --from DIR   # use mods.json and base_items.json already saved in DIR
 *
 * Run it again after each game patch. The raw files are ~25 MB; the slim file is ~2 MB.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SOURCE = "https://repoe-fork.github.io/poe2";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outFile = join(root, "public", "data", "poe2-data.json");

const fromIdx = process.argv.indexOf("--from");
const fromDir = fromIdx > -1 ? process.argv[fromIdx + 1] : null;

async function load(name) {
  if (fromDir) return JSON.parse(await readFile(join(fromDir, `${name}.json`), "utf8"));
  const url = `${SOURCE}/${name}.json`;
  console.log(`Downloading ${url}`);
  const res = await fetch(url, { headers: { "User-Agent": "affix-ledger-data-script/0.1 (personal tool)" } });
  if (!res.ok) throw new Error(`${url} answered HTTP ${res.status}`);
  return res.json();
}

const [mods, baseItems] = await Promise.all([load("mods"), load("base_items")]);

// Equipment bases only: the item domain, released, with a name.
const bases = Object.values(baseItems)
  .filter((b) => b.domain === "item" && b.release_state === "released" && b.name)
  .filter((b) => !["HiddenItem", "FishingRod"].includes(b.item_class))
  .map((b) => ({
    name: b.name,
    itemClass: b.item_class,
    tags: b.tags,
    dropLevel: b.drop_level,
    implicits: b.implicits,
  }));

// Prefixes and suffixes that can roll on items. Uniques, monster and map mods are dropped.
const itemMods = Object.entries(mods)
  .filter(([, m]) => m.domain === "item" && (m.generation_type === "prefix" || m.generation_type === "suffix"))
  .filter(([, m]) => m.text)
  .map(([id, m]) => ({
    id,
    name: m.name,
    slot: m.generation_type,
    type: m.type,
    groups: m.groups,
    level: m.required_level,
    text: m.text,
    tags: m.implicit_tags,
    // Keep the order: the first tag the item has decides the weight.
    spawn: m.spawn_weights.map((w) => [w.tag, w.weight]),
  }));

const out = {
  source: SOURCE,
  generatedAt: new Date().toISOString(),
  bases,
  mods: itemMods,
};

await mkdir(dirname(outFile), { recursive: true });
await writeFile(outFile, JSON.stringify(out));
console.log(`Wrote ${bases.length} bases and ${itemMods.length} mods to ${outFile}`);
