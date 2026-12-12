# Final UI Tokens — Diegetic Stage

**Status:** Live in `apps/game/src/ui/tokens.css`.  
**Direction:** Diegetic political-life stage (dark atmosphere + gold command chrome + parchment/newsprint materials).  
**Slice:** Home (office) + Assembly (chamber) first; other desks inherit shell chrome.

## Locked palette

- Canvas: `#0a1018` / `#060a10`
- Glass HUD: translucent navy panels with gold hairlines
- Accent / gold: `#c9b27a`
- Burgundy signal header: `#6e2c32`
- Parchment: `#e8dcc4` ink `#2a2418`
- Type: Fraunces (display) + Sora (UI)

## Shell geometry

- Identity rail with procedural player portrait
- Thin top chrome (brand · republic · date · End Turn)
- Stage backdrop per screen (`public/stages/office.jpg`, `chamber.jpg`)
- Floating HUD panels over the stage (not spreadsheet cards)

## Portraits

Procedural SVG compositor: `apps/game/src/ui/portrait.tsx`  
Deterministic from politician id + party accent + office attire + age band.  
Role locks for President / Speaker / party leaders / player.
