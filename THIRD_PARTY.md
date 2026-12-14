# Third-party notes

- KayKit Adventurers / Character Animations: CC0. This update does not bundle KayKit model or animation files; it uses lightweight procedural weapon-arc and cast poses inspired by the same combat-animation approach so loading size does not grow.
- Kenney game assets: CC0. This update does not bundle Kenney model files; village crates, barrels, fences, and flowers are procedural low-poly geometry drawn with InstancedMesh.
- Three.js: MIT, already vendored in `vendor/three.min.js`.
- MediaPipe hand/face models: already vendored for the existing battle hand simulation and reused in adventure mode; no additional model download was added.

## 연동 (선택, 런타임 포함 아님)
- Supabase (Apache-2.0) https://github.com/supabase/supabase — REST 연동만, SDK 미포함
- Dify (Dify Open Source License, Apache-2.0 기반 추가 조건) https://github.com/langgenius/dify — API 연동만
- Langflow (MIT) https://github.com/langflow-ai/langflow — API 연동만
- OpenHands (MIT) https://github.com/OpenHands/OpenHands — 개발 도구, 미포함
- Browser Use (MIT) https://github.com/browser-use/browser-use — 테스트 도구, 미포함
