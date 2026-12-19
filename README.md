# Affix Ledger

A personal Path of Exile 2 item evaluator. Paste an item copied from the game and it shows,
for every affix, which mod it is, its tier, how good the roll is, and whether a better tier
exists at this item level. It also lists the mods that could still roll in the open slots.

Personal tool. Not affiliated with or endorsed by Grinding Gear Games.

Build calculations (the Build tab, and the "Path of Building" box in comparisons) are done by
[Path of Building Community, PoE2 edition](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2),
MIT licence, copyright its contributors. The app downloads it from that project's GitHub; it is
not part of this repository.

## Running it on Windows

### One-time setup

1. **Node.js LTS** from <https://nodejs.org>. This runs the build tools and the TypeScript code.
2. **Rust** from <https://rustup.rs>. Tauri's small native shell is written in Rust.
3. **Microsoft C++ Build Tools** (the installer offers "Desktop development with C++"). Rust needs
   Microsoft's linker on Windows. If you have Visual Studio with C++ installed already, skip this.
4. **WebView2** is already part of Windows 10 and 11, so there is nothing to install. It is the
   Edge engine that draws the app's window.

### Every time

```powershell
npm install          # first time, and after package.json changes
npm run tauri dev    # opens the desktop app, reloading as you edit code
```

`npm run dev` alone serves the same page at <http://localhost:1420> in a normal browser,
which is handy for quick UI work. `npm run tauri build` makes an installer under
`src-tauri/target/release/bundle/`.

### Using it

- **Hotkey:** in game, hover an item and press **Ctrl+D**. A popup appears beside the mouse.
  Press Esc, or click back into the game, to close it. The main window must be open (it can sit
  minimised).
- **Paste:** copy an item with **Ctrl+Alt+C** (the advanced copy, with tiers and roll ranges)
  and paste it into the main window's box.

- **Compare with your gear:** open your character screen, hover each item you're wearing and
  press **Ctrl+Shift+D** to save it as equipped. From then on every Ctrl+D popup starts with
  "Better / Worse / About the same than your equipped …", stat by stat. Set what each stat is
  worth to your build under *Stat weights* in the main window.

While the app runs, Ctrl+D and Ctrl+Shift+D belongs to it in every program (so a browser's "bookmark this page"
won't work until you close Affix Ledger).

### After a game patch

```powershell
npm run data
```

This downloads fresh `mods.json` and `base_items.json` from the RePoE project
(<https://repoe-fork.github.io/poe2/>) and writes the slimmed `public/data/poe2-data.json`.

## How it is built

```
src/core/           Pure TypeScript: no UI, no network, no Tauri. Unit-tested.
  types.ts          The shapes of a parsed item and its mods.
  parseItem.ts      Clipboard text -> ParsedItem.
  gameData.ts       Loads the data file, finds bases, turns data text into templates.
  evaluate.ts       Matches each affix to a data mod; tiers, roll %, open slots, candidates.
  __fixtures__/     Item texts the tests run against.
src/App.tsx         The main window: paste box and results.
src/Overlay.tsx     The hotkey popup.
src/EvaluationView.tsx   The results display, shared by both windows.
src/ComparisonView.tsx   Better / worse than your equipped item.
src/EquippedPanel.tsx    Saved gear and stat weights (main window).
src/PaperDoll.tsx   The equipment screen, in both windows.
src/core/compare.ts Stat totals, differences and the weighted score.
src/core/planner.ts Resistance/attribute totals, caps, swap warnings.
src/core/campaign.ts Campaign rewards and resistance penalties (1.0).
src/core/assess.ts  Puts comparison and planner together for one item.
src/store.ts        Build profiles in localStorage.
scripts/build-data.mjs   Downloads and slims the RePoE data.
src-tauri/          The Rust shell that turns the page into a Windows app.
```

**Why the core is separate.** Everything that knows about Path of Exile lives in `src/core` and
never touches the screen, the clipboard or the network. That makes it quick to test
(`npm test` runs in well under a second), and it can be reused unchanged in a web version later.

**How an affix is matched.** Each stat line is turned into a *template* by replacing numbers
with `#`, so `+64(60-79) to maximum Life` becomes `+# to maximum Life`. The game data's text
`+(60-79) to [Life|maximum Life]` is cleaned and templated the same way. Among the data mods
that can spawn on this base and share the template, the evaluator picks the one whose ranges
contain the rolled values (and whose name matches, when the advanced copy gives one).

**Which mods can spawn on a base.** Each mod has an ordered list of `(tag, weight)` pairs and each
base has tags such as `boots`, `int_armour`. Walking the list, the first tag the base has decides
the weight. The PoE2 export only carries 0 or 1 here, so it says *whether* a mod can roll, not
*how likely*. Real odds need community-gathered weights, which come later with the craft advisor.

**Tiers.** All tiers of one mod share a `type`. Sorted by required level, the highest is tier 1.
The in-game "Tier" number from the advanced copy is kept as well, in case it is counted differently.

## How the hotkey works

There were three ways to avoid pasting. Each has a different trade-off:

| Approach | How it works | Why chosen or not |
| --- | --- | --- |
| **Hotkey that copies for you** (built) | Ctrl+D is registered with Windows; when pressed, the app presses Ctrl+Alt+C, reads the clipboard and shows a popup | One key press, one action: exactly what GGG's tool policy allows |
| Clipboard watcher | The app checks the clipboard every fraction of a second and reacts to any item text | Reading the clipboard on a timer is what the policy forbids, and it also fires on copies you didn't mean to evaluate |
| Reading the game's screen or memory | Screen capture plus text recognition, or reading the game process | Prohibited outright, and fragile |

The pieces, all in `src-tauri/src/lib.rs` and `src/Overlay.tsx`:

1. **Global shortcut** (`tauri-plugin-global-shortcut`). Windows' `RegisterHotKey` lets one
   program claim a key combination system-wide, even while another window (the game) has focus.
   Windows then sends that program a message whenever the keys are pressed.
2. **Simulated key press** (`enigo` crate). This calls Windows' `SendInput`, which injects key
   events as if typed. We send Ctrl+Alt+C, so the game copies the hovered item with full detail.
   Every key pressed is released again, so nothing is left stuck down.
3. **Clipboard** (`tauri-plugin-clipboard-manager`). Before copying we save what you had copied
   and clear the clipboard; we then check every 20 ms, for at most 0.6 s, until text starting
   with `Item Class:` appears; finally your old clipboard text is put back. This short check
   happens only inside the one key press, never on its own.
4. **Second window.** `tauri.conf.json` declares a hidden, borderless, always-on-top window called
   `overlay`. Rust moves it beside the mouse (flipping left near the screen edge), sends it the
   item text as an *event*, and shows it. Both windows load the same page; `main.tsx` checks the
   window's label to choose the paste screen or the popup.
5. **Events.** Rust calls `emit_to("overlay", "item-copied", text)`; the popup's React code
   subscribes with `listen("item-copied", ...)`. Events are Tauri's message channel from Rust
   to the web page.

## Build profiles

Each build (character) has its own saved gear, stat weights, planner numbers and campaign
progress. Switch, add, rename or delete builds at the top right. Everything lives in one
`localStorage` entry (`src/store.ts`); the first time you run this version, the gear and
weights from the older single-build version are moved into a build called "My character".

## Resistance planner and campaign rewards

The *Planner* tab adds up, for each resistance: your saved gear, the permanent campaign
rewards you have ticked, what you enter for passives and other sources, and the elemental
penalty for where you are playing (Act 2 -10% up to -60% in maps; chaos has none). Bars turn
green at the cap, amber within 10%, red below. Attributes work the same way, against what your
gems need.

The campaign list (`src/core/campaign.ts`) is for version 1.0, from third-party guides.
Rewards found in only one guide are marked "check in game".

The comparison uses this too (`compareWithCaps` in `src/core/planner.ts`): instead of raw
resistance, it scores the change in *effective* resistance, the part up to the cap. Losing
fire resistance you have to spare costs nothing; losing it below the cap costs a lot. If a swap
would leave a resistance under the cap, or attributes below what you need, the popup says
"Better stats, but risky" and lists why, and the slot glows orange.

## Upgrade shopping list (Gear tab)

The comparison run in reverse (`src/core/shopping.ts`). It values what you wear with your
weights, values a *typical* roll (the middle of the best tier at your chosen item level) of
every mod that can appear on that base, then greedily picks the most valuable mods, respecting
3 prefixes, 3 suffixes and one mod per group, until they beat your item. That list is what to
look for. Stats you are short of, from the planner, are listed above it.

## Stash sweeper (Stash tab, Ctrl+Shift+S)

Hover items in a stash tab and press Ctrl+Shift+S to add them. `src/core/sweep.ts` compares
each with your gear (cap-aware) and suggests: **Equip** (better, no risk), **Keep** (risky
upgrade, about as good, unique, or nothing to compare to), **Craft base** (normal or magic at
item level 80+, or a rare with an open slot and two top-tier mods you value), **Salvage** (has
quality or sockets, for the salvage bench) or **Vendor**. No "sell" in SSF.

## Crafting advisor (Evaluate tab)

`src/core/craft.ts` suggests the next currency for the item, best first, with odds. The odds
count every mod tier that could roll as equally likely, because PoE2's data does not include
real mod weights; use them to compare options. It knows: Transmutation, Augmentation, Regal,
Alchemy, Essences, Exalted (and the Sinistral/Dextral Exaltation omens), Greater/Perfect orbs,
Chaos (and Omen of Whittling, which removes the lowest-level mod), Annulment and Divine.

## Loot filter rules (Loot filter tab)

`src/core/filter.ts` writes filter blocks. A filter is a list of `Show`/`Hide` blocks: conditions
(`Class`, `BaseType`, `Rarity`, `ItemLevel`) that must all match, then styling (`SetBorderColor`,
`SetFontSize`, `PlayAlertSound`, `MinimapIcon`). The game uses the first block that matches, so
paste these at the top of your filter. They only `Show`, so they cannot hide anything.

## The equipment screen

`src/PaperDoll.tsx` draws your saved gear laid out by body slot. It is a CSS grid with *named
areas*: the `grid-template-areas` rule in `App.css` is a little text map of the layout
(`"weapon ring1 body ring2 offhand"`), and each slot box declares which area it fills. Changing
the arrangement means editing that map, not the React code. The slot the item you are looking
at would go into gets a CSS class (`better`, `worse`, `similar`) that sets a coloured border
and glow, and shows the score. Hovering a slot shows its mods in a tooltip. The popup shows a
smaller version of the same component (`compact`).

## How "better" is decided

`src/core/compare.ts` adds up every stat line on each item by its `#` template (implicit, runes
and explicit mods together), then takes new minus equipped for each stat. Each difference is
multiplied by your weight for that stat, and the products are summed into one score. Above +5 is
"better", below -5 "worse", in between "about the same". Weights are "worth of one point
compared with one point of life", so the default resistance weight of 1.5 says 10% fire
resistance is worth 15 life. Stats you haven't weighted are listed but don't count.

This is a simple linear model: it ignores caps (resistance beyond 75% is wasted) and how stats
multiply together in damage. A Path of Building calculation would capture those; it is a
possible later step.

Equipped items and weights are kept in the window's `localStorage`, a small key/value store the
app keeps on disk between runs.

## Path of Building engine (Build tab)

Plan your build in the Path of Building app as usual, then link it in the **Build** tab: pick
the build from the list and press Link. Whenever you press Save in PoB, the app notices within
two seconds and reloads it. (Or paste a PoB build code instead: Import/Export Build, Generate,
Copy; a pobb.in link works too.) From then on every item you check gets a
"Path of Building" box with the real change in DPS, life, energy shield, effective HP and the
biggest hit of each damage type you can survive, with your passive tree, ascendancy, gems and
configuration all counted. Each profile keeps its own code.

**Which gear?** By default the gear you captured in game with Ctrl+Shift+D replaces the gear
saved in the PoB build, slot by slot, so the numbers follow what you are actually wearing.
Untick the box on the Build tab to use the build's own gear instead.

**The verdict** looks at three numbers, with Hardcore in mind: DPS, effective HP, and the
*lowest* max hit (the damage type most likely to kill you). Better or worse means they agree.
"More damage, but less survivable" and "Safer, but less damage" mean they disagree, and that
call is yours. Changes under 1% count as no change.

### How it works

- **PoB is a Lua program.** Its calculations don't need its window: PoB ships a "headless"
  mode for its own tests. `src-tauri/src/pob/bridge.lua` is our version of that wrapper. It
  points PoB's file paths at its folder, loads a build, places your gear, and asks PoB's own
  `GetMiscCalculator` the same "what if I wore this?" question PoB's item tooltips use.
- **LuaJIT is built into the app** by the `mlua` crate (`features = ["luajit", "vendored"]`),
  compiled from source by the same Microsoft C++ tools that build the rest. PoB uses two newer
  pieces of LuaJIT syntax (`a += 1` and `t?.x`), which recent LuaJIT supports.
- **One thread owns the engine.** A Lua interpreter can only be used by one thread at a time,
  so the engine lives on its own thread and the windows send it jobs (`src-tauri/src/pob/mod.rs`).
  Starting PoB takes 2 to 3 seconds, loading a build under half a second, and comparing an
  item a few hundredths of a second.
- **Download and updates** (`src-tauri/src/pob/update.rs`). On every start the app fetches
  PoB's release manifest, a list of every file with its SHA-1 fingerprint, from the project's
  release branch on GitHub. It downloads only the files that changed, checks each against its
  fingerprint before saving it, and skips what the calculations don't need (images, fonts,
  older passive trees, PoB's own Windows programs). The first download is about 1,300 files
  and 40 MB, under a minute. Offline, the copy you already have is used. Files live in the
  app's data folder, under `path-of-building`.
- **The live link** (`src-tauri/src/pob/files.rs`). PoB saves each build as an .xml file in
  `Documents\Path of Building (PoE2)\Builds`, or wherever its options say (`buildPath` in its
  `Settings.xml`). The app lists those files, and while one is linked it checks the file's
  "last modified" date every two seconds; a new date means you saved, so it reloads. It only
  ever reads the file. If you run a portable copy of PoB, set its Builds folder with "change".
- **Build codes** are the build's XML, compressed with zlib and written as URL-safe base64.
  `decode_build` reverses that in Rust before PoB sees it.

Two engine tests download the real PoB and run it; they are skipped by default because they
need the internet:

```powershell
cd src-tauri
cargo test -- --ignored end_to_end
cargo test -- --ignored build_code
```

## Passive tree (Tree tab)

The whole passive tree, drawn by the app in its own style (none of GGG's artwork is used).
Choose a class and ascendancy, then click passives. As in the game, only passives joined to
ones you already have can be taken: they wear a green ring, and the rest are dimmed. A click on
a taken passive refunds it and everything that depends on it. Attribute passives
ask which attribute. "Spend" switches between normal points and weapon-set points. Hover any
passive to see its stats and, from Path of Building, exactly what taking or refunding it would
do to your DPS, life, effective HP, max hits and resistances. Search highlights matching
passives. Each change is saved to the profile as a build code; "Copy build code" takes it back
into Path of Building for gems, items and configuration.

With no build yet, the tab offers a class to start from. If the profile is linked to a PoB
file, the tree is read-only until you choose to edit here; your first change then ends the
link (the PoB file itself is never changed).

**Icons.** Each passive gets a small icon by what it does (life, energy shield, mana, fire,
cold, lightning, chaos, attack, spell, critical, speed, minion, projectile, area, flask,
spirit, curse), and attribute passives show S, D or I. Zoomed out, passives become dots in their
icon's colour, so you can see at a glance where life or fire clusters sit. The equipment
screen uses the same icon set for its empty slots.

The icons are original, drawn for this app as SVG path data in `src/core/icons.ts`, so there is
no artwork licence to worry about. `passiveIcon` picks one from the passive's stat text with a
list of keyword rules; the first matching rule wins, so "minion life" is a minion passive and
"attack speed" a speed one.

### How it works

- **Layout.** `AL_tree` in `bridge.lua` reads PoB's processed tree: every passive's position,
  name, type and stats, and the connections between them, including the curved ones (two
  passives on the same circle, with its centre and radius). The data keeps ascendancies far from
  the tree; `placeAscendancies` (`src/core/tree.ts`) moves the chosen one into the open centre,
  as in game.
- **Drawing.** `TreePanel.tsx` paints it on a `<canvas>`, a blank bitmap the code draws on.
  That is much faster than one page element per passive (about 5,000 of them). Panning and
  zooming change a scale and an offset and repaint. Zoomed out, small passives become dots so
  the shape of the tree stays readable.
- **Rules.** Clicks go to `AL_treeAction`, which calls PoB's own `AllocNode` / `DeallocNode`,
  `SelectClass`, `SelectAscendClass` and `SwitchAttributeNode`. The app never decides what is
  allowed; PoB does. On top of that, the app only lets you click passives next to your tree
  (`availableNodes` in `src/core/tree.ts`), one point at a time like the game.
- **Previews** use PoB's calculator with `addNodes` / `removeNodes`, the same as PoB's own
  passive tooltips.
- **Saving.** After each change the engine saves the build as XML; Rust compresses it into a
  build code (`encode_build`) for the profile, and remembers that it already holds that build
  so nothing is reloaded.

## Hardcore helpers (milestone 11)

**Setup wizard.** The first launch walks through six short steps: name the profile, pick
what the character mostly does (melee, ranged, caster or minions), choose where you are in
the game, link a Path of Building build or start one on the Tree tab, and learn the gear
capture keys. The build type fills in *starter stat weights* (`src/core/presets.ts`), so
comparisons make sense before you have tuned anything. Settings can run it again.

**Plain-English "why".** Every comparison, and the Path of Building impact box, now ends
with one sentence such as "Better: you'd gain 37 to maximum life, even though you'd lose 5%
increased movement speed." It is built from the biggest weighted gain and the biggest loss
(`src/core/explain.ts`).

**Danger check.** The banner under the header compares you with careful Hardcore targets for
the area you pick: elemental and chaos resistance, life plus energy shield, and the lowest
max hit from Path of Building. The targets in `src/core/danger.ts` are rules of thumb, not
official numbers. The popup shows a one-line version, so you see it before you equip anything.

**Defence report card (Defences tab).** Grades A to F for each defence, and suggests the
single item in your stash sweep list that helps most without pushing another resistance
below the cap or costing more than 20 life (`src/core/report.ts`).

**Vendor/loot mode (Ctrl+Shift+Q).** The popup shows only a large "Upgrade" or "Not an
upgrade", and closes itself after a moment when the answer is no. Press the key again to
return to full details.

**Levelling helper.** While your stage is in the campaign, the Evaluate tab and popup point
out weapon damage per second, movement speed on boots, and resistances that matter for the
next act (`src/core/levelling.ts`). It hides itself once you reach maps.

**Craft with what I have (Craft tab).** Type how many of each currency you hold. The app
checks every equipped item and stash sweep item and lists the best step you can afford for
each, with the chance it rolls something you value. Mods are treated as equally likely,
because GGG does not publish the real weights.

**Settings tab.** Rebind the four hotkeys (click a box, press the combination), change the
popup size and where it appears, choose a theme (Ember, Slate or High contrast) and a text
size. Hotkeys are saved in `settings.json` in the app's config folder and re-registered at
once; if a combination is taken by another program the old keys are put back
(`src-tauri/src/settings.rs`).

**Backup.** Settings can save every profile, gear capture, stash list, build link, tree and
weight into one `.json` file, and restore it later. Only the app's own `affix-ledger*`
storage is included.

**Help (F1).** Press F1 anywhere in the main window for a card of hotkeys and tab
summaries. Esc closes it.

## Installer and auto-update

Releases are built by GitHub Actions (`.github/workflows/release.yml`) on a Windows machine:
it runs the tests, builds the NSIS installer (`Affix.Ledger_x.y.z_x64-setup.exe`), signs the
update with the project's private key and publishes a GitHub release with `latest.json`.

When the app starts it fetches `latest.json` from the newest release. If the version is newer
it shows a banner; nothing downloads until you press **Install and restart**. The download is
checked against the public key in `tauri.conf.json`, so only builds signed with the matching
private key are accepted (`src/Updates.tsx`). Settings has a **Check for updates now** button.

Your profiles, settings and Path of Building data live in your user folders, not the install
folder, so updates keep them.

To release a new version: change `version` in `package.json`, `src-tauri/tauri.conf.json` and
`src-tauri/Cargo.toml`, commit, then `git tag v0.2.0` and `git push origin v0.2.0`.

The private key and its password are stored only as the repository secrets
`TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. If they are lost, already
installed copies cannot accept updates any more and must be reinstalled by hand once.

## Finding and keeping builds (Build tab)

**Find and keep builds** has buttons that open poe.ninja's PoE 2 builds, Maxroll and Mobalytics
guides, and pobb.in in your web browser. Searching those sites from inside the app isn't
possible: poe.ninja's build and character data is an internal API that it closes to other
programs, and the guide sites offer none.

Importing is the quick part. Copy a Path of Building code, or a pobb.in or pastebin link, and
switch back to the app: a banner offers **Import to library**. (Rust checks the clipboard only
when the window gets focus, and only ever hands build codes and those links to the window;
anything else you copy is ignored. Settings can turn this off.) You can also paste into the
import box.

The **library** keeps each build as a PoB code with a name and your notes. **Use for** puts it
on the current profile (replacing a linked PoB file, after asking); **New profile with it**
starts a fresh profile; **Copy code** gives you the code for Path of Building itself. The
library is part of the Settings backup.

Class, ascendancy, level and main skill are read from the build's XML in Rust
(`pob_build_info` in `src-tauri/src/pob/mod.rs`) without starting the engine.

## Dual wielding

One-handed weapons (claws, daggers, wands, sceptres, spears, flails and one-hand swords, axes
and maces) fit the off hand too (`slotsFor` and `pickSlot` in `src/core/compare.ts`). A
captured one-hander fills an empty main hand first, then an empty off hand when the main hand
holds a one-hander too; the popup and the Evaluate tab let you choose the hand yourself.

## Tests

```powershell
npm test             # run once
npm run test:watch   # re-run on every save
```

The fixtures in `src/core/__fixtures__/` were written by hand from the data. Real copies from
your own stash make the best fixtures: save one as a `.txt` file there and add a test.
