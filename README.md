# Affix Ledger

A personal Path of Exile 2 item evaluator. Paste an item copied from the game and it shows,
for every affix, which mod it is, its tier, how good the roll is, and whether a better tier
exists at this item level. It also lists the mods that could still roll in the open slots.

Personal tool. Not affiliated with or endorsed by Grinding Gear Games.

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

1. In game, hover an item and press **Ctrl+Alt+C** (the advanced copy, which includes tiers and
   roll ranges). Plain **Ctrl+C** also works, but hybrid mods can't be told apart from it.
2. Paste into the box with Ctrl+V.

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
src/App.tsx         The React window: paste box and results.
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

## Tests

```powershell
npm test             # run once
npm run test:watch   # re-run on every save
```

The fixtures in `src/core/__fixtures__/` were written by hand from the data. Real copies from
your own stash make the best fixtures: save one as a `.txt` file there and add a test.
