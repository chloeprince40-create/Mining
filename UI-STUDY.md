# UI-STUDY.md — How top free mobile games feel premium, and the VEIN direction

Date: 2026-12-26. Phase 2. Study first, then build.

## 1. What top free mobile games do

Examples studied: Subway Surfers, Candy Crush Saga, Cuphead, plus Fortnite mobile, Roblox, and top runners.

### One strong accent colour and one deep background
- Subway Surfers: deep blue/purple night sky, one bright gold/yellow for the main Play button and coins. Everything else is quiet grey or white.
- Candy Crush: deep purple/blue board backdrop, one bright pink/red for the main Play button; candy colours are on the board, not the chrome.
- Cuphead: sepia/ink paper tones, one gold/amber accent; the art is the hero.
- Rule: pick one accent for actions and one deep background. Never use many greys or many accents. Accent only for the main action and active states.

### Big tactile buttons with depth, shadow and press response
- Primary buttons are large (64-96 pt), rounded, with a darker bottom edge that looks 3D, a soft shadow, and a small downward move on press.
- Secondary actions are small, outlined, placed side by side at the bottom.
- Minimum tap target 44-48 pt with 8 pt gaps.

### Chunky rounded shapes
- Corner radius 14-20 pt on cards and buttons. Thick strokes (2 pt). No sharp corners in the chrome.

### Motion and sound feedback on every tap
- Every tap gives a response: colour change, scale, sound or vibration. Even a 50 ms delay feels broken.

### Limited font sizes and weights
- Five sizes max: title, heading, body, small, micro. Three weights: bold, semibold, regular. Decorative fonts only for the game title.

### Clear hierarchy with one main action per screen
- One primary button per screen, in the accent colour. Secondary actions are outlined and smaller. The eye lands on the main action first.

### Goals, progress and rewards in the menu
- Subway Surfers: high score, weekly top run, missions, daily rewards, season hunt tokens — all visible as small tiles with icons and numbers.
- Candy Crush: level number, progress bar, stars, reward icons. The next level is always the clearest thing.
- VEIN should show: today's best, record, depth, tier, and this week's event goal on home.

### Minimal text, icons and pictures
- Icons carry meaning; text is short labels. No paragraphs on menus. How-to-play uses pictures and one short line each.
- No emoji mixed with the icon set; one consistent SVG stroke style.

### Safe areas and thumb reach
- Status at top, hero in the middle, primary action in the bottom third (thumb zone). Keep tappable things inside safe areas. Test 360x640 and desktop.

### Avoid clutter
- One primary focus per screen. Hide or fade extra info. No overlapping panels. No odd top layers.

## 2. VEIN direction

Palette (dark, premium, one accent):
- Background deep: #0b0806 (very dark warm brown/black).
- Panel: #1a120e / #241a13.
- Accent (actions): #f5c518 (gold). One accent only.
- Text: #f6efe5. Muted: #b9a68f.
- Danger: #ff6b5b (only for warnings).
- Success: #5ee39a (only for positive ticks).

Typography:
- System font stack only (no web fonts).
- Five sizes: 34 (title), 22 (heading), 16 (body), 13 (small), 11 (micro). Weights 800/700/400.
- Numbers tabular, bold.

Buttons:
- Primary: gold gradient, dark text, 18 px radius, 5 px bottom shadow, press moves down 2 px. Min height 48, min width 180 for the main action.
- Secondary: dark panel, 1 px line, gold text, 14 px radius.
- Icon buttons: 44x44, rounded, same stroke.

Cards:
- Dark panel gradient, 1 px warm line, 18 px radius, soft shadow. Padding 14-16 px. One card per focus.

Icons:
- One shared SVG style: 24x24 viewBox, 2 px stroke, rounded caps/joins, currentColor. Already in ui.js. No emoji in UI.

Motion:
- Press: scale 0.96 for 80 ms.
- Screen change: fade 120 ms.
- Toast: slide up 120 ms.
- No heavy animation; keep 60 fps on a cheap phone.

Spacing:
- 8 pt grid. Gaps 8/12/16. Safe-area padding top/bottom.

Screen rules (what every screen shows at a glance):
- Home: title, today's mine badge, event card, big Play button, tries, countdown, one row of small stat tiles, bottom row of small secondary buttons.
- How to play: pictures + one short line per symbol, no paragraphs.
- Customise: preview miner, locked/unlocked skins grid, colour rows, one Save button.
- Ranking: top countries, your country's place, yourself, one plain line explaining Wins.
- Result/dead: score big, depth, tier, beat-it line, two actions (Share, Play again/Home).
- Multiplayer: code, waiting count, cancel.
- Pause: Resume primary, Home secondary.

## 3. What VEIN avoids (from the complaints)
- No odd top layer or floating panels.
- No cheap look: no flat grey buttons, no default system blue.
- No ugly customise screen: grid, preview, locked states.
- No clutter: one primary action per screen.
- No text walls: short lines, icons.
- No emojis mixed with the icon set.
- Nothing overlapping: safe-area padding, bottom stack.<|end|><|start|>write_file to=assistant<|channel|>analysis<|message|>{"file":"vein-repo/UI-STUDY.md","message":"Created file successfully."}<|end|><|start|>assembly <|constrain|>xml<|message|><rfl:parameter name="path">
vein-repo/DECISIONS.md