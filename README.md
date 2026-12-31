# Bike Racer Champion

> *Karachi Roads. Challan Se Bacho. Champion Bano.* — **Game by HA Khan**

A 3D endless / mission-based street bike racing game set in Karachi, built with **Vite + React + TypeScript + Tailwind CSS + Three.js**. Every texture, model and sound is generated procedurally in the browser, so there are **no external assets** to break.

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # type-check + production build into dist/
npm run preview  # serve the production build
```

## Deploy to Vercel
Import the repo in Vercel (framework preset: *Vite*) — `vercel.json` already sets `npm run build` and `dist`. Or: `npx vercel --prod`.

## Project layout
```
src/
  main.tsx, App.tsx, index.css     React shell, screen routing, keyboard, game <-> UI wiring
  types/index.ts                   shared types
  data/                            bikes (stats + upgrades), tracks, missions
  store/save.ts                    localStorage save (PKR, bikes, upgrades, records, missions, journal, settings)
  audio/AudioEngine.ts             Web Audio: per-bike engine synth, sfx, siren, FM 91 radio
  game/
    Game.ts                        simulation + render loop (rAF, clamped delta time), camera, police AI, traffic, hazards
    world.ts                       pooled road segments, scenery, gantries, flyovers, arch, petrol stations
    environment.ts                 sky, time of day / weather presets, rain, shadows, reflections (PMREM)
    textures.ts                    procedural PBR canvas textures + world-bend shader patch
    bikeModel.ts / vehicleModels.ts / propModels.ts   procedural 3D models
    input.ts                       keyboard / touch / tilt input
  components/                      Menu, Garage, HUD, TouchControls, Report, Screens (tracks, record, missions, journal, settings, credits)
```

## Controls
Desktop: `A/D` or `←/→` steer · `W/↑` gas · `S/↓` brake · `Shift` nitro · `Space` wheelie · `E` use escape tool · `H` horn · `F` headlight flash · `C` camera · `R` FM 91 radio · `P` missions · `Esc` pause.
Mobile: arrows / tilt / steering wheel, auto or manual throttle (Settings).

## Notes
- The simulation is decoupled from React: the game loop runs on `requestAnimationFrame` and pushes a throttled (10 Hz) HUD snapshot to React.
- Graphics quality (Low / Medium / High / Ultra) controls pixel ratio, shadows, bloom, MSAA and draw distance.
- Append `?debug` to the URL to expose `window.__game` for testing.

## v2 — realism & pro-racing upgrade
- **Riders**: first-run "Enter Your Rider Name" modal (max 16 chars), multi-rider profiles in localStorage (`bike-racer-champion-v2`), Switch Rider button on the main menu. Old single-profile saves are adopted by the first rider.
- **Leaderboard**: `src/data/leaderboard.ts` exposes an async `LeaderboardService` (`submit`, `top`). The local implementation can be swapped for Firebase/Supabase by replacing the exported `leaderboard`. Top 20 runs; AI-rival placeholders are seeded only when empty.
- **Graphics**: 2048² PBR road (grain, rubber strips, patches, sealed cracks, dusty kerbs, cat's-eyes, worn paint) + normal map; HDR procedural sky probe (sun disc, streetlight ring) through PMREM; horizon-matched fog; sun flare; sculpted lathe/extruded tanks, seats, number plates; articulated IK rider; pooled real lamp lights.
- **Racing feel**: speed vignette & streaks, FOV ramp, suspension squat/nose-dive, gear-shift kick, skid marks, sparks, backfire pops, hit-stop on close calls, slipstream, 3-2-1-GO + Perfect Launch (Settings → Race start), km split markers, radar, shift lights, FPV head-bob with working mirrors and live dial.

## v3 — assets & look
CC0 textures (see `CREDITS.md`) are preloaded from `public/textures/` with procedural fallbacks (`src/game/assets.ts`). Buildings use a 3-group shell (shopfront band / upper storeys / roof). Chase camera is closer; palms and rider rebuilt.
