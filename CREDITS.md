# Credits

**Bike Racer Champion — Game by HA Khan** (design, code, procedural 3D models, audio, UI).

## Bundled third-party textures (all CC0 / public domain — no attribution required, credited anyway)
Files live in `public/textures/` and were resized/compressed to 256–512 px JPEG (each ≤ 80 KB, ~370 KB total).

| File | Source | Original asset | License |
|---|---|---|---|
| `asphalt_diff.jpg`, `asphalt_rough.jpg` | [Poly Haven](https://polyhaven.com/a/asphalt_02) | `asphalt_02` (crop, mirror-tiled) | CC0 |
| `pavement.jpg` | [Poly Haven](https://polyhaven.com/a/concrete_pavers_02) | `concrete_pavers_02` | CC0 |
| `concrete.jpg` | [Poly Haven](https://polyhaven.com/a/concrete_wall_007) | `concrete_wall_007` | CC0 |
| `facade_office_a.jpg`, `facade_office_a_em.jpg` | [ambientCG](https://ambientcg.com/a/Facade012) | `Facade012` colour + emission | CC0 |
| `facade_office_b.jpg`, `facade_office_b_em.jpg` | [ambientCG](https://ambientcg.com/a/Facade015) | `Facade015` colour + emission | CC0 |
| `facade_panel.jpg` | [ambientCG](https://ambientcg.com/a/Facade001) | `Facade001` colour | CC0 |

Every texture has a procedural fallback: if a file is missing or fails to load, the game logs one `console.info` line and uses a generated canvas texture instead.

## Procedurally built (no external files)
All bikes, riders, cars, buses, rickshaws, the police Dala, palm trees (curved trunk + arching fronds), lamps, gantries, signs, shopfronts, sky and audio are generated in code.
Free `.glb` vehicle / palm packs were looked for (Kenney, Quaternius, Poly Pizza) but their downloads are script- or login-gated, so no model files are bundled.
