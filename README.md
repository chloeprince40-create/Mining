# VEIN

VEIN is a free one-thumb browser game for phones. You dig down a daily mine, collect gems in chains, manage energy, and compete by country. No ads, no accounts, no payments.

Live: https://vein-7uzt2z.freebuff.site

## Install and run locally

```
npm install
npm run icons
npm run build
npx serve dist/public
```

Then open the URL printed by `serve`.

## Engine tests

```
node --test test/engine.test.js
```

14 tests cover the engine (RNG, generation, step, scoring, simulation).

## Balance run

```
node tools/balance.js
```

Runs the section 14 bots on 1000 seeds and writes `balance/report.md`. Gate values: `gate.greedyMin` = 13, `gate.greedyMax` = 341.

## Deploy

```
npm run build
```

Deploy `dist/manifest.json` with the Sites tooling. Set `CONFIG.launchDate` in `src/engine/config.js` to the UTC date of the deploy before building.
