#!/usr/bin/env bash
# Builds a debug-signed APK with the Android command line tools, no Gradle.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
sdk="${ANDROID_SDK_ROOT:?set ANDROID_SDK_ROOT to an Android SDK with build-tools 34.0.0 and platforms;android-34}"
bt="$sdk/build-tools/34.0.0"
platform="$sdk/platforms/android-34/android.jar"
out="$here/build"
rm -rf "$out" && mkdir -p "$out/res" "$out/gen" "$out/classes" "$out/dex"

"$bt/aapt2" compile --dir "$here/res" -o "$out/res.zip"
"$bt/aapt2" link -o "$out/app-unsigned.apk" -I "$platform" \
  --manifest "$here/AndroidManifest.xml" -R "$out/res.zip" \
  --java "$out/gen" --min-sdk-version 24 --target-sdk-version 34 --version-code 1 --version-name 1.0

"${JAVA_HOME:?set JAVA_HOME to a JDK 17}/bin/javac" -source 11 -target 11 -classpath "$platform" \
  -d "$out/classes" "$here/java/dev/saii/quranlabtest/MainActivity.java" "$out/gen/dev/saii/quranlabtest/R.java"

"$bt/d8" --lib "$platform" --min-api 24 --output "$out/dex" $(find "$out/classes" -name '*.class')

cp "$out/app-unsigned.apk" "$out/app.apk"
(cd "$out/dex" && zip -q "$out/app.apk" classes.dex)

"$bt/zipalign" -f 4 "$out/app.apk" "$out/app-aligned.apk"

ks="$out/debug.keystore"
"${JAVA_HOME}/bin/keytool" -genkeypair -keystore "$ks" -storepass android -keypass android \
  -alias androiddebugkey -dname "CN=Android Debug,O=Android,C=US" -keyalg RSA -keysize 2048 -validity 10000 >/dev/null 2>&1

"$bt/apksigner" sign --ks "$ks" --ks-pass pass:android --key-pass pass:android \
  --out "$out/quranlab-test-debug.apk" "$out/app-aligned.apk"
"$bt/apksigner" verify --print-certs "$out/quranlab-test-debug.apk" | head -3
echo "APK: $out/quranlab-test-debug.apk"
