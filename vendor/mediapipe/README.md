# MediaPipe Tasks Vision 0.10.14 (내장 사본)

손 조작(배틀 모드)용 손·얼굴 인식 모델과 실행 파일이에요. 외부 CDN이 막히거나 느린 환경(학교·회사 와이파이, 일부 휴대폰)에서도 손 조작이 켜지도록 저장소에 함께 넣었어요.

- `vision_bundle.mjs`, `wasm/*` — npm `@mediapipe/tasks-vision@0.10.14` 그대로 (Apache-2.0)
- `hand_landmarker.task`, `face_landmarker.task` — Google MediaPipe 공개 모델 (storage.googleapis.com/mediapipe-models, Apache-2.0)
- `battle/handworker.js`가 이 폴더를 먼저 쓰고, 실패하면 CDN으로 넘어가요.
