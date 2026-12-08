# تسميع — Android wrapper

A thin WebView around the deployed test page
(`/quranlab-test` on the `quranlab-test` branch). It is not part of the web app and
is never merged into `main`.

- Grants the WebView microphone access (`onPermissionRequest` + `RECORD_AUDIO`).
- Allows media to play without a tap (`setMediaPlaybackRequiresUserGesture(false)`).
- Loads the preview URL in `MainActivity.DEFAULT_URL`; an `url` string extra overrides it.

Build without Gradle, using the Android command line tools:

```sh
./build.sh          # needs JAVA_HOME, an Android SDK with build-tools 34 and platform 34
```

Output: `build/quranlab-test-debug.apk`, signed with a throwaway debug keystore.
