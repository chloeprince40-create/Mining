# VEIN-META.md — What VEIN learns from Cuphead, Subway Surfers and Candy Crush

Date: 2026-12-26. Phase 1 of the "learn from the hits" project.

## Shared success factors (all three)

1. A look or character people remember in one second.
2. A goal that is more than a score: a level, a chapter, a thing to reach.
3. First 10 seconds that feel good and need no reading.
4. Fresh content forever.
5. Players who talk about it and bring other players.

## Cuphead

What worked:
- One unforgettable look: 1930s hand-drawn cartoon, 60,000 frames, 3 hours of jazz. 2M copies by end 2017, 3M in first year. The look made strangers pick it up before gameplay did.
- Hard but always fair. Simple controls; mastery, not complexity. Bosses change form and attack pattern as they progress, giving anticipation.
- Word of mouth and video: difficulty made people watch and talk. The fandom began before launch (trailer 2013).
- No marketing plan; the art carried discovery.

What lost players:
- Too hard for many: a lot of players could not finish. Some quit before seeing content.
- Originally only boss fights; players wanted full levels. Studio added levels after feedback, delaying launch.
- No gentle path: a new player meets the full difficulty at once.

What VEIN copies:
- One clear, premium look for miner and mine (amber/gold miner, warm tan sand, solid gems, one icon style). Keep it unforgettable and consistent.
- Hard but fair: deterministic rules, no gotcha deaths, red danger cue growing with depth, always at least one free column.
- Visible progress into new forms: depth zones and tiers change the mine's feel.

What VEIN avoids:
- No wall of difficulty at the start: start calm, ramp with depth (already in place).
- Always a way forward: at least one free column, no unavoidable lava/rock.
- Gentle first run: tutorial teaches by playing.

## Subway Surfers

What worked:
- Instant fun, understood in 2 seconds. Swipe three ways. 4.5B+ downloads, about 1M a day, 100M+ monthly players.
- New city every 3 weeks: fresh content forever, World Tour updates.
- Characters to collect: goals beyond score.
- Free play funded by ads (about 90% of revenue from ads); almost zero paid user acquisition; players share clips on TikTok.
- Works offline, short sessions, no friction.

What lost players:
- Repetition: every run can feel the same if content stalls.
- Too many ads in some versions.
- Sequel (Subway Surfers City) needed a pivot: progression-oriented experience without cannibalising the original.

What VEIN copies:
- First 10 seconds feel good and need no reading (tutorial + visual cue).
- Goals beyond score: depth tiers with names and rewards.
- Collectable miners/cosmetics unlocked over days.
- Shareable result card to drive word of mouth (TikTok-style "beat this").
- Fresh content plan: weekly event themes (phase 2).

What VEIN avoids:
- No ads that block play; any future ads are opt-in rewarded only.
- No paywall or waiting for lives.
- Vary the mine by depth zones so runs do not feel identical.

## Candy Crush

What worked:
- Clear goal: one next level with a number, so you know you improved. 17k+ levels, about 45 new levels a week.
- Easy early levels, hard ones feel great to beat. Every move gives a small reward (sound + word).
- Friends: see their level, send lives. Social pull.
- 5B+ downloads, about 80-100M monthly players, about $1B a year.
- Opt-in rewarded ads only; no forced ads for spenders; least friction possible.

What lost players:
- Waiting for lives, hard paywalls, ads: players feel forced to pay.
- Level 65 was too hard: highest conversion but highest churn; making it easier retained players longer.
- High-pressure monetisation and misleading ads cause churn.

What VEIN copies:
- Progression ladder in the mine itself: named depth tiers (100m, 250m, 500m, 1000m) every run aims for.
- Reaching a tier is a clear, visible win moment (banner + sound) saved to the player record; each tier gives a reward (unlockable miner skin).
- Small rewards on progress: milestone toasts, score pops, gem sounds.
- Social: country ranking and multiplayer; result card says "beat this".

What VEIN avoids:
- No lives, no waiting, no paywalls. Free play always works.
- No forced ads. Any future ads are opt-in rewarded only.
- No difficulty wall that churns players: early tiers reachable, ramp is smooth.

## VEIN phase 1 decisions (mapped)

- Tier ladder: 100m (Mine Gate) -> unlocks Ruby skin; 250m (Crystal Hall) -> Sapphire; 500m (Deep Squeeze) -> Emerald; 1000m (The Bottom) -> Gold.
- Cosmetics: full miner skins unlocked by tier; existing colour customisation stays free and unchanged.
- Result card: dead screen shows score, depth, tier reached, and "Beat it: reach Xm". Screenshot-friendly layout.
- First 10 seconds: tutorial teaches by playing; first run starts tutorial automatically; tiny visual hand cue.
- Identity: keep one premium amber/gold look; consistent icon set; no new icon styles.
- No change to daily mine, practice, 2-player multiplayer, flags, ranking, localStorage, deterministic engine rules. ruleVersion bumped 67 -> 68 for client refresh.