# 🏍️ Bike Racer Champion

**Karachi Roads. Challan Se Bacho. Champion Bano.**  
*Game by HA Khan*

A fast, smooth 3D street bike racing game set on the roads of **Karachi, Pakistan**, built with **Three.js, Vite, and TypeScript** for both desktop and mobile browsers.

---

## ✨ Features

- **Karachi Environments:** Race across Karachi-inspired locations including **Shahrah-e-Faisal**, **Saddar**, **DHA**, and **Airport Road** with local traffic, shopfronts, gantries, and golden-hour lighting.
- **Iconic Bikes:** Choose and upgrade from **CD 70**, **CG 125**, and **150cc Street Racer** — each with distinct handling, torque, and exhaust feel.
- **Natural Rider Posture:** Clean, upright everyday commuter riding style with smooth corner leaning and wheelies.
- **Game Modes:**
  - **Chill Ride:** Endless traffic weaving with near-miss combo multipliers.
  - **Escape Mode:** Outrun the **Sindh Police Dala** using collectible tools (Spikes, Oil Slick, Nitro Boost, Decoy).
- **Karachi Hazards & Mechanics:**
  - **E-Challan Cameras:** Overhead speed cameras that flash and penalize your score if you get caught.
  - **Live Petrol Refueling:** Pull into petrol pump lanes to refuel before you run dry.
  - **Road Hazards:** Potholes, open manholes, and speed breakers.
- **Garage, Audio & Leaderboard:**
  - First-time **Nickname** entry and persistent local high scores (`localStorage`).
  - **FM 91 Radio** toggle, engine audio, horn, police sirens, and multiple camera views (`Chase`, `Action`, `1st-Person`).
- **Mobile & Desktop Ready:** Optimized for smooth **60 FPS** with responsive **portrait and landscape** layouts and proper **multi-touch** controls (steer + brake/nitro/wheelie simultaneously).

---

## 🎮 Controls

### Desktop (Keyboard)
| Action | Key |
| :--- | :--- |
| Steer Left / Right | `A` / `D` |
| Accelerate | `W` |
| Brake | `S` |
| Nitro Boost | `Shift` |
| Wheelie | `Space` |
| Use Tool | `E` |
| Horn | `H` |
| Flash | `F` |
| Switch Camera | `C` |
| FM 91 Radio Toggle | `R` |
| Missions | `P` |
| Pause | `Esc` |

### Mobile (Touch)
- Full on-screen multi-touch controls for **Left/Right Steer**, **Brake**, **Nitro**, **Wheelie**, **Camera**, **Horn**, **Tool**, and **Flash**.
- Supports both **Portrait** and **Landscape** orientations (landscape recommended for the best view).

---

## 🛠️ Tech Stack

- **Web Game:** Three.js, TypeScript, Vite
- **Deployment:** Vercel (configured via `vercel.json` for Vite SPA)
- **Experimental (`unity/`):** Contains an initial, untested Unity 2022 LTS C# script architecture for future scaling.
