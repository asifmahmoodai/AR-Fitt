# ARFitt mobile

The default Flutter build opens the live ARFitt website in an embedded web view. The Android bundled test build uses the web source from this workspace. Both builds use the online ARFitt services and require internet access for catalog, accounts, and try-on. Camera permission is limited to ARFitt’s HTTPS origin.

Use Flutter 3.50.3, JDK 21, Android SDK APIs 35 and 36, and Android NDK 28.2.13676358 to build the Android test app. The WebView plugin is pinned to 6.2.0-beta.3 for compatibility with the Android Gradle plugin.

```sh
flutter pub get
flutter analyze
flutter build apk --debug --target-platform android-arm64
```

The APK is written to `build/app/outputs/flutter-apk/app-debug.apk`. The debug package has a separate ID so it can install alongside the earlier Android test app. The iOS project requires a Mac with Xcode for building and testing.

## Android test build with the current web source

Build `AR-fitt_web_FE` with `PUBLIC_URL=/` and `REACT_APP_NODE_BACKEND_BASE_URL=https://api.arfitt.com`. Zip the contents of the resulting web build directory as `assets/web/frontend.zip` in this Flutter project. `index.html` must be at the root of that ZIP. Then run:

```sh
flutter build apk --debug --target-platform android-arm64 --dart-define=ARFITT_BUNDLED_FRONTEND=true
```

The Android test build serves the packaged React screens at the ARFitt HTTPS origin and uses the live API for accounts, catalog data, and cloud try-on. Rebuild the APK to include later frontend changes.

## Android local development

Start the web frontend on Windows at `http://localhost:3000` with `REACT_APP_NODE_BACKEND_BASE_URL=http://localhost:3001`. Start the Node API on port `3001` with `ALLOWED_ORIGIN_URL=http://localhost:3000` and the local database configured. The phone accesses the database through the Node API.

If ADB runs in WSL and the ARFitt servers run on Windows, start the loopback proxy in a separate WSL terminal from this Flutter project directory. Use the PC's current Wi-Fi IPv4 address from `ipconfig`. This PC currently uses `192.168.1.36`:

```sh
python3 tool/wsl_local_proxy.py 192.168.1.36
```

With the Android phone or emulator connected and authorized in ADB, run:

```sh
adb devices
adb reverse tcp:3000 tcp:3000
adb reverse tcp:3001 tcp:3001
flutter run --dart-define=ARFITT_LOCAL=true
```

For a local APK, use `flutter build apk --debug --target-platform android-arm64 --dart-define=ARFITT_LOCAL=true`. The same reverse ports are needed when testing an installed local APK. ADB running directly on Windows can forward to the Windows servers without the WSL proxy. Live try-on and photo cleanup still require configured iKawn and OpenAI services and internet access.

On this PC, Task Scheduler runs **ARFitt Local Android Connection** at Windows sign-in. Its action passes the PC Wi-Fi IP and the phone's Wireless debugging address to `tool/keep_local_android_connected.sh`. The task runs the WSL proxy, reconnects to the paired phone when its address is reachable, and restores ports 3000 and 3001 after reconnects. Update the task arguments if either address changes and automatic discovery does not find the phone. Start the Windows frontend and API separately.

## Android release bundle

Set `storeFile`, `storePassword`, `keyAlias`, and `keyPassword` in the ignored `android/key.properties` file using the owner's Google Play upload key. Relative keystore paths start in `android/`. Then run `flutter build appbundle --release`. The bundle is written to `build/app/outputs/bundle/release/app.aab`. Without `android/key.properties`, the build produces an unsigned bundle for verification.
