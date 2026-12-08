# The Android app (one screen: the recitation page)

Built and signed with the SDK components pulled straight from Google's repository, no Gradle:

```
curl -O https://dl.google.com/android/repository/build-tools_r34-linux.zip          # aapt2, d8, apksigner, zipalign
curl -O https://dl.google.com/android/repository/platform-34-ext7_r03.zip           # android.jar
curl -O https://repo1.maven.org/maven2/com/microsoft/onnxruntime/onnxruntime-android/1.30.0/onnxruntime-android-1.30.0.aar
kotlinc -jvm-target 11 -cp android.jar:ort/classes.jar core/src/*.kt kotlin/Port.kt app/src/tilawa/app/*.kt -d out/classes
aapt2 compile --dir app/res -o out/res.zip && aapt2 link -o base.apk -I android.jar --manifest app/AndroidManifest.xml -A app/assets out/res.zip
d8 --lib android.jar --min-api 24 --output out/dex @classlist.txt kotlin-stdlib.jar
zip base.apk classes.dex lib/arm64-v8a/*.so && zipalign -p 4 && apksigner sign
```

Assets the app reads: `tables.json`, `phrases-v1.json` (from `core/assets`), `ref-v2.json` and
`madani-pages-v1.json` (from `packages/core/assets`, not committed), `quran-uthmani.json` and `surahs.json`
(from the web app's `public/data`, not committed), `surah_names.ttf`.

The model is not in the APK: on first run the app downloads
`https://tilawa.dev/v1/models/spliced-clean-lite/1-int8/{model.onnx,manifest.json}` into its files dir
(24 650 054 bytes, sha256 4974de78…0f1b) and works offline after that.

Signed with a local debug key, so it installs by sideload and updates only with the same key.
