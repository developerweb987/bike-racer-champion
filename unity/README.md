# Bike Racer Champion — Unity 2022 LTS (URP) port
**Game by HA Khan** · *Karachi Roads. Challan Se Bacho. Champion Bano.*

This folder holds the **C# source, build tooling and Vercel config** for a Unity/WebGL version of the game. It is separate from the
working Three.js build in `../src`. The scripts are written against Unity 2022.3 LTS + URP and the legacy Input Manager, with **no third-party packages**.

> ⚠️ **Status: not compiled or run in Unity yet.** Unity isn't available in the environment where this was written, so treat the
> scripts as a carefully written first pass: open the project, fix any stray compile error the console reports, and expect to tune
> physics numbers by feel. The 3D art (bike/rider/traffic/road prefabs), audio clips and the scene are **not** included — see "Content you must author".

## Folder structure
```
unity/
├─ vercel.json                         # Brotli headers for the WebGL build (copied into Build/WebGL by the build script)
├─ Assets/
│  ├─ Scenes/Game.unity                # (you create) single scene: menu + game
│  ├─ Prefabs/  Bikes/ Traffic/ Road/ Modules/ Tools/ UI/
│  ├─ Resources/
│  └─ Scripts/
│     ├─ Core/        Enums.cs · BikeCatalog.cs (CD70 / CG125 / GS150 specs + upgrades) · GameManager.cs (state, scoring x1–x7, economy, run lifecycle)
│     ├─ Data/        PlayerData.cs (multi-rider PlayerPrefs profiles) · Leaderboard.cs (ILeaderboardService + local top-20 + seeded rivals)
│     ├─ Player/      MotorcycleController.cs (physics) · RiderAnimator.cs (humanoid IK posture) · BikeRig.cs (prefab → controller binding)
│     ├─ Traffic/     TrafficManager.cs (pooled, lane-following AI, crash/close-call/slipstream) · TrafficVehicle.cs
│     ├─ World/        RoadStreamer.cs (pooled 40 m segments + deterministic modules) · TrackConfig.cs (ScriptableObject per road) · FloatingOrigin.cs
│     ├─ Hazards/     RoadHazards.cs (potholes / manholes / speed breakers / oil · E-Challan gantry · Petrol station)
│     ├─ Police/      PoliceChaser.cs (Sindh Police Dala) · ToolInventory.cs (Spikes, Oil, Nitro, Decoy + trap + toolbox pickup)
│     ├─ Cameras/     CameraRig.cs (Chase / Handlebar / Action)
│     ├─ Audio/       AudioManager.cs (RPM-pitched engine, siren, FM 91, pooled SFX; WebGL-safe)
│     ├─ InputSys/    RiderInput.cs (keyboard + touch + tilt) · TouchButton · SteeringWheelUI
│     ├─ UI/          NicknameScreen · MenuController · HudController · LeaderboardScreen · ReportScreen
│     └─ Editor/      WebGLBuild.cs  (menu: BikeRacer ▸ Apply WebGL Settings / Build WebGL)
```

## Setup (≈ 20 min)
1. Unity Hub → **Unity 2022.3 LTS** → new project **3D (URP)** → close it, copy this `Assets/` and `vercel.json` over the new project's.
2. *Edit ▸ Project Settings ▸ Player ▸ Other Settings ▸ Active Input Handling* = **Both** (or Input Manager (Old)). Color space **Linear**.
3. Create the scene `Assets/Scenes/Game.unity` with these objects:
   | Object | Components |
   |---|---|
   | `GameManager` | `GameManager`, `FloatingOrigin` (target = Player) — assign every reference field |
   | `Player` (tag Player) | `MotorcycleController`, kinematic `Rigidbody`, a small **trigger** `CapsuleCollider` (≈ 0.4 r × 1.8 long) |
   | `Traffic` | `TrafficManager` (player + `defs[]`: minibus, rickshaw, hatchback, sedan, van, loader, bike) |
   | `Road` | `RoadStreamer` (player) |
   | `Police` | `PoliceChaser` (+ pickup-truck model with red/blue lights), `ToolInventory` |
   | `CameraRig` | `CameraRig` (bike + Main Camera) |
   | `Audio` | `AudioManager` (assign clips) |
   | `Canvas` | `MenuController`, `HudController`, `NicknameScreen`, `LeaderboardScreen`, `ReportScreen`, touch controls (`TouchButton`, `SteeringWheelUI`) |
4. **Bike prefabs** (`GameManager.bikePrefabs[3]`, order CD70 / CG125 / GS150): hierarchy `Root ▸ Lean ▸ Pitch ▸ {Body, Handlebars ▸ FrontWheel, RearWheel, Rider}`; add `BikeRig` and wire pivots. Rider = Humanoid avatar + `Animator` (IK Pass on) + `RiderAnimator`, with empty anchors `gripL/R` (on bar ends), `pegL/R`, `kneeHintL/R` (beside the tank, slightly forward — this is what removes the frog-leg stance).
   Visual cues: CD70 slim; **CG125 boxy chrome-trimmed tank + loud exhaust**; **150cc muscular tank shrouds + visible front disc brake**.
5. **Tracks**: *Create ▸ BikeRacer ▸ Track* ×4 (Shahrah-e-Faisal golden hour with flyovers + green gantries, DHA coastal dusk, Airport Road night + runway approach lights, Saddar neon heritage/Empress-Market-style). Fill the segment / module prefabs, skybox, fog and sun values; put them in `GameManager.tracks`.
6. **Modules**: `ChallanGantry` (one trigger collider per lane + `ChallanLaneTrigger` children, plus a warn-zone collider on the root), `PetrolStation` (lane trigger under canopy), `RoadHazard` on pothole/manhole/breaker/oil prefabs (trigger colliders), `ToolboxPickup` on cardboard-box prefabs (scatter them in Escape mode via your segment prefabs).
7. Materials: URP/Lit. For wet/worn asphalt use a tileable CC0 albedo + **normal (low strength 0.1–0.3) + smoothness** map; wet = higher smoothness, no heavy bump. Add a URP Volume (ACES tonemap, subtle bloom only on desktop quality tiers).

## Design notes
* **Physics** (`MotorcycleController`): torque-curve engine, drag, front-biased braking, gear/RPM model; lane weaving is exponentially smoothed (`rate≈15–20/s`) so taps feel instant; **lean follows lateral acceleration** (`tanφ = a_y/g`); **wheelie** is a pitch ODE (engine/pull torque vs gravity restoring torque, whose lever shrinks as the rider shifts the COM back) with a loop-out crash at ~57°; spring-damper suspension gives squat/nose-dive/bump response. Everything in the hot path is allocation-free.
* **Perf for WebGL**: object pools for road, traffic; box-test collisions (no physics scene for traffic); floating origin; `Application.targetFrameRate = 60`; HUD text at ~12 Hz; `MaterialPropertyBlock` for tints; static batching on road prefabs; use GPU-instanced materials for props; keep real-time shadows to the sun only (cascade count 2) and bake/blob-shadow everything else; texture atlases ≤ 1024 for mobile.
* **Persistence**: `PlayerPrefs` JSON per nickname (`BRC_profile_v1_<name>`), index of riders, local leaderboard (`BRC_leaderboard_v1`). On WebGL, PlayerPrefs are persisted in IndexedDB (call `PlayerPrefs.Save()` — already done on every write).
* **Online leaderboard later**: implement `ILeaderboardService` (Firebase / Supabase / PlayFab REST via `UnityWebRequest`) and assign `Leaderboard.Service = new MyOnlineBoard();` once at boot. Nothing else changes.
* **Audio**: short compressed clips only (Vorbis, "Compressed In Memory"), no streaming. The splash "tap/press any key" calls `AudioManager.Unlock()` — required by browser autoplay rules. FM 91 is a rotation of looping clips/jingles.

## Content you must author / source
Bike & rider models (+ humanoid rig), traffic prefabs (minibus with truck art, yellow/green CNG rickshaw, hatchback, sedan, van, loader), road/building/palm prefabs per track, gantry + petrol-station + flyover + Saddar arch models, police Dala pickup, cardboard toolbox, trap props, UI sprites/prefabs, and the audio clips. CC0 sources: Poly Haven, ambientCG, Kenney, Quaternius, Poly Pizza, freesound (check each license).

## Build & deploy to Vercel
1. Unity: **BikeRacer ▸ Build WebGL (Vercel)** (applies Brotli, no decompression fallback, IL2CPP/Wasm, exceptions off). Output: `Build/WebGL/` — it also receives a copy of `vercel.json`.
2. Deploy (CLI, easiest):
   ```bash
   npm i -g vercel
   cd Build/WebGL
   vercel --prod            # framework: Other; no build command; output dir: .
   ```
   Or push `Build/WebGL` contents to a Git repo (commit the folder — don't let `.gitignore` exclude it) and import the repo in Vercel with **Framework = Other**, **Build Command = (empty)**, **Output Directory = .** .
3. `vercel.json` sets `Content-Encoding: br` + correct `Content-Type` for `.wasm.br / .js.br / .data.br`, and long-cache for `/Build/*`. If you instead choose **Gzip** compression, change `br` → `gzip` and the file extensions to `.gz`. Never mix compression formats between the Unity setting and the headers (symptom: "Unable to parse Build/*.framework.js.br" in the console).
4. Large builds: Vercel's single-file limit is 100 MB on the free plan — keep `.data` under that (compress textures/audio; Addressables or a CDN if you outgrow it).
5. Test locally before deploying: `npx serve Build/WebGL` won't set the Brotli headers — use Unity's *Build and Run*, or `cd Build/WebGL && vercel dev`.

## Credits
**Game by HA Khan** — shown on the splash, main menu footer, leaderboard and post-run reports (`Brand.Credit`).
