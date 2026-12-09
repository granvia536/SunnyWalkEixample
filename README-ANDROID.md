# SunnyWalk Android APK

The Android project is generated from the existing Vite/React app by Capacitor during the GitHub Actions build. The app ID is `com.granvia536.sunnywalk`.

## One-time release signing setup

A release APK can only update an installed copy when every release uses the same private signing key. Keep the keystore backed up somewhere private. Never commit it to this repository.

1. On a computer with a JDK installed, open PowerShell in a private folder and create the keystore:

   ```powershell
   keytool -genkeypair -v -keystore sunnywalk-release.jks -alias sunnywalk -keyalg RSA -keysize 2048 -validity 10000
   ```

   Keep the keystore password, key password and alias safe. Use `sunnywalk` as the alias if following this command.

2. Convert the keystore to one-line Base64 and copy it:

   ```powershell
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("$PWD/sunnywalk-release.jks")) | Set-Clipboard
   ```

3. In GitHub, open **SunnyWalk → Settings → Secrets and variables → Actions → New repository secret**. Add these four repository secrets:

   - `ANDROID_KEYSTORE_BASE64` — paste the Base64 value copied in step 2.
   - `ANDROID_KEYSTORE_PASSWORD` — the keystore password.
   - `ANDROID_KEY_ALIAS` — `sunnywalk`.
   - `ANDROID_KEY_PASSWORD` — the key password.

4. Open **Actions → Build SunnyWalk Android APK → Run workflow**. The workflow will build and upload an artifact named `SunnyWalk-release-signed-<run number>`.

Only install the **signed release APK** for normal use. The debug APK is for testing and has a different signing certificate.

## Updating

Every push to `main` or manual workflow run increments the Android version code and builds a new APK. Install the new signed APK over the existing app; do not uninstall the old app. Android will retain app data when the package ID and signing key stay the same.

This workflow produces an APK artifact; it does not silently install updates on the phone. For each update, download the new signed APK from the Actions run and open it on Android to install it over the existing version.
