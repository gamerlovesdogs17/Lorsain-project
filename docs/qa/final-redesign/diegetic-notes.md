# Diegetic Stage UI — Home + Assembly slice

**Theme:** Diegetic stage (office / chamber backdrops + gold glass HUD + parchment)  
**Portraits:** Procedural low-detail SVG (`apps/game/src/ui/portrait.tsx`) with role locks  
**Assets:** `apps/game/public/stages/office.jpg`, `chamber.jpg`

## Shipped in this slice

- Diegetic `GameShell` identity rail + thin topbar + stage backdrop layer
- Home rebuilt as office-day layout (urgent feed, agenda clipboard, identity plaque, action bar)
- Assembly overview rebuilt with hemicycle overlay, major-figure portraits, relationships, parchment bill
- Tokens retuned to gold/parchment materials

## Capture

Run (when Playwright available):

```bash
$env:QA_OUT_DIR="docs/qa/final-redesign/diegetic"
$env:QA_MANIFEST="docs/qa/final-redesign/diegetic-manifest.json"
node scripts/final-redesign-qa-capture.mjs
```

Focus review: `home-desktop-*`, `assembly-desktop-*`, tablet 834.

## Follow-ups (later desks)

- Campaign / Election Night / Government / Party inherit shell but still use older desk chrome
- Broader portrait lock catalog for named Terena founders
- Physical iPad gesture pass deferred
