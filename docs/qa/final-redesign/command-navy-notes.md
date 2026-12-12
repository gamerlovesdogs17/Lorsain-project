# Command Navy strategy UI revamp — QA notes

**Theme:** Command Navy (dark slate-navy + steel cyan)  
**Layout:** context rail | stage | inspector  
**Capture:** `docs/qa/final-redesign/command-navy/`  
**Manifest:** `docs/qa/final-redesign/command-navy-manifest.json` (33 shots, OK)

## What changed

- Live tokens in `apps/game/src/ui/tokens.css` (`color-scheme: dark`)
- Shell rebuilt with `strategy command-navy` classes; docked inspector rail on desktop
- Title / New Game / Settings / Studio share the dark ops palette
- Fraunces + Sora type pair; letter-mark nav icons (no emoji chrome)

## Viewports captured

| Area | Desktop 1440 | Tablet 834/1024 | Phone 390 |
|------|--------------|-------------------|-----------|
| Home | yes | yes | yes |
| Assembly | yes | yes | yes |
| Party / Government / Courts / Elections | yes | yes | — |
| Campaign / Foreign / News / Archive / Orgs / Economy | yes | partial | — |
| Provinces (Terena) | yes | landscape | — |
| Settings | yes | — | yes |
| Election Night | yes | — | — |

## Residual

- Extended Safari/iPadOS gesture pass still deferred
- Some older light hardcoded fills may remain on rarely visited nested drawers; stage grammar + tokens cover primary desks
- Full Scenario Studio tablet matrix should be re-run after future Studio layout edits
