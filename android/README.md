# 📱 팜 월드 전용 안드로이드 앱 (com.seacat.farmvillage)

웹 게임(farm-village)을 **앱 안에 통째로 담아** 인터넷 없이도 켜지는 전용 APK 입니다.
Play 스토어를 거치지 않고 Releases 에서 내려받아 설치해요.

| 항목 | 값 |
|---|---|
| 앱 이름 | 팜 월드 |
| 패키지 | `com.seacat.farmvillage` |
| 버전 | `version.json` 의 버전 (예: 2026.12.10.11) → versionCode `2026121011` |
| minSdk / targetSdk | 24 / 34 |
| APK 크기 | 약 26 MB (손 인식 모델 30 MB 포함, 압축) |
| 다운로드 | https://github.com/aa7230-max/farm-village/releases/download/apk-latest/farm-world.apk |
| 릴리스 페이지 | https://github.com/aa7230-max/farm-village/releases/tag/apk-latest |

## 설치

1. 폰 브라우저에서 위 다운로드 링크를 연다 (`farm-world.apk` 가 바로 받아져요).
2. 설치 화면에서 "출처를 알 수 없는 앱 설치 허용"을 켠다.
3. 첫 실행 때 나오는 **카메라 권한** 창에서 **허용**을 누른다 → 손 제스처가 바로 동작해요.

## 카메라(손 제스처)가 되게 만든 방법

웹뷰는 그냥 두면 카메라를 막아요. 그래서 두 겹으로 열어 줍니다.

1. **앱 권한** — `AndroidManifest.xml` 에 `CAMERA`·`INTERNET` 권한과 `uses-feature camera(required=false)`,
   실행하자마자 `MainActivity.askCamera()` 가 Android 런타임 권한을 요청해 허용을 받아 둡니다.
2. **웹뷰 권한** — 페이지가 `getUserMedia` 를 부르면 `WebChromeClient.onPermissionRequest` 가
   `PermissionRequest.RESOURCE_VIDEO_CAPTURE` 를 그대로 승인합니다(`MainActivity.FarmChrome`).
   앱 권한이 아직 없으면 그 요청을 잠시 들고 있다가 권한 허용 직후 승인해요.
3. **안전한 출처** — 게임 파일은 `assets/www` 에 담고, 앱이 켜질 때 `AssetServer` 가
   `http://127.0.0.1:<포트>/index.html` 로 내보냅니다. `file://` 에서는 브라우저가
   Web Worker·모듈 동적 import·getUserMedia 를 막지만, 127.0.0.1(localhost)은 https 처럼
   '안전한 출처'로 인정돼요. 그래서 손 인식(MediaPipe, wasm+워커)도 웹과 똑같이 돌아갑니다.
   (`res/xml/network_security_config.xml` 에서 앱 안 평문을 허용 — 게임 파일은 127.0.0.1 로만 오고 바깥 서비스는 모두 https)

## 빌드 (자동)

`.github/workflows/android-apk.yml` — `main` 에 웹/앱 파일이 올라오면 자동으로:

1. `tools/sync-android-web.py` 가 웹 파일(index.html·game.js·battle/·assets/·vendor/mediapipe/ 등)을
   `android/app/src/main/assets/www` 로 복사
2. `./gradlew assembleRelease` 로 서명된 APK 생성. 서명 키는 저장소에 두지 않고 GitHub Secrets
   `FARM_KEYSTORE_B64`(keystore 파일 base64)·`FARM_KS_PASS`·`FARM_KEY_ALIAS`·`FARM_KEY_PASS` 에서 읽어요.
   (같은 키로 서명해야 다음 버전이 앱 삭제 없이 덮어 설치됩니다)
3. 서명·카메라 권한·필수 웹 파일 포함을 검사
4. Releases `apk-latest` 에 `farm-world.apk` 업로드(덮어쓰기)

Actions 탭에서 수동 실행(`Run workflow`)도 됩니다.

## 빌드 (내 PC 에서)

```bash
cd android
python3 ../tools/sync-android-web.py          # 웹 파일 채우기
python3 ../tools/make-android-icons.py        # (아이콘 바꿀 때만) res/mipmap-* 생성
./gradlew assembleRelease -PfwVersionName="$(python3 -c "import json;print(json.load(open('../version.json'))['version'])")"
# 결과: android/app/build/outputs/apk/release/app-release.apk
```

서명 키는 저장소에 올리지 않아요. 로컬에서는 `android/keystore.properties` 에

```
storeFile=/절대경로/farm-world.jks
storePassword=...
keyAlias=farmworld
keyPassword=...
```

를 두면 `./gradlew` 가 그 키로 서명합니다. (없으면 release 빌드는 일부러 실패)

## 구조

```
android/
├── settings.gradle · build.gradle · gradle.properties
├── gradle/wrapper · gradlew
└── app/
    ├── build.gradle                      버전·서명·SDK 설정
    └── src/main/
        ├── AndroidManifest.xml           CAMERA·INTERNET·uses-feature
        ├── java/com/seacat/farmvillage/
        │   ├── MainActivity.java         전체화면 웹뷰 + 카메라 권한 + 웹뷰 권한 승인
        │   └── AssetServer.java          127.0.0.1 로 웹 파일 내보내기
        ├── assets/www/                   ← 빌드할 때 웹 파일이 채워짐 (.gitignore)
        └── res/                          아이콘·테마·로딩/오류 화면
```
