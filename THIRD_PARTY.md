# Third-party notes

- KayKit Adventurers / Character Animations: CC0. This update does not bundle KayKit model or animation files; it uses lightweight procedural weapon-arc and cast poses inspired by the same combat-animation approach so loading size does not grow.
- Kenney game assets: CC0. This update does not bundle Kenney model files; village crates, barrels, fences, and flowers are procedural low-poly geometry drawn with InstancedMesh.
- Three.js: MIT, already vendored in `vendor/three.min.js`.
- MediaPipe hand/face models: already vendored for the existing battle hand simulation and reused in adventure mode; no additional model download was added.

## 연동 (선택, 런타임 포함 아님)
- Supabase (Apache-2.0) https://github.com/supabase/supabase — REST 연동만
- Dify (Dify Open Source License) https://github.com/langgenius/dify — API 연동만
- Langflow (MIT) https://github.com/langflow-ai/langflow — API 연동만
- OpenHands (MIT) https://github.com/OpenHands/OpenHands — 개발 도구, 미포함
- Browser Use (MIT) https://github.com/browser-use/browser-use — 테스트 도구, 미포함

- Leira PixelFX (Instagram reel DgkhYKSBHCm): free program; its library mixes original Leira effects (license not clearly stated on the site checked 2026-12-17), pixelfx.io effects (MIT) and OpenGameArt effects (CC0). This update bundles none of those assets; pixel VFX are original 12x12 procedural maps drawn in code, reinterpreting only the presentation principles (pixel sprites, frame-step animation, elemental palettes).
- Grimoire Showdown reel (Dg6SXX0NZ9Z): reference only for slash staging principles (sequential invisible cleaves); no assets, characters or code copied.

- Sword-world hand logic (our own code, MIT): battle/notouch.js reimplements only the core principles (finger-load/fist state machine, palm/back normal check, 35ms velocity-prediction interpolation, worker frame-drop in gesture.js/handworker.js) in original lightweight form; hands.js was not copied wholesale. Small Magic v2.2.1 MIT notice: battle/LICENSE-small-magic.txt.
- patch-gg/pixelfx (https://github.com/patch-gg/pixelfx): LICENSE directly verified 2026-12-17 — MIT, Copyright (c) 2026 Patch / Hugo Duprez. This update copies no pixelfx code or sprite sheets; selective lightweight absorption (with MIT notice) is on the idea board for a later version, fitted to the line-art/map-harmony direction.
- PVFX Foundry (reel DhDCicdNvcp): CC0 claimed by the reel; direct licence text was not verified in this update, so no PVFX assets were copied. v55 uses only the palette/skin-tint principle with original procedural effects (battle/harmony.js FX_SKINS). patch-gg/pixelfx remains MIT as noted above; no pixelfx code or sprites copied in v55 either.
- Sword-world map/skills (our own code, MIT): smash/ reinterprets the village layout (walled town, streets, windmill, keep, river) and the skills.js "base effect + variant" table structure in original procedural form; realms.js/village.js/hands.js were not copied wholesale, and no models/textures/audio were brought in. Small Magic v2.2.1 MIT notice remains in battle/LICENSE-small-magic.txt; nothing from Small Magic v2.3.0+ (Patch licence) is used.
- Explosion staging (reel DfJ9wwroK76): reference only for the principle sequence (white core flash → irregular flame shards → dark smoke → double shock ring → gravity debris); no assets or code copied.
