# ProofNest Android App — Build, Signing & Release Guide

ProofNest runs from one shared React + Vite codebase (`frontend/`), deployed simultaneously as:
- **Website (Vercel):** `https://proofnest-frontend.vercel.app/`
- **Native Android App (Capacitor):** Package ID `com.proofnest.app`, App Name `ProofNest`

Both clients share the exact same Node.js backend (`https://proofnest-backend.onrender.com`), Python FastAPI OCR/AI service (`https://proofnest-ai.onrender.com`), and MongoDB Atlas database.

---

## 1. Prerequisites (Local Android Build Machine)

1. **Node.js 20+** and **npm 10+**
2. **JDK 17** (e.g., Android Studio embedded JBR or Eclipse Temurin 17)
3. **Android Studio** (or Android SDK command-line tools with `ANDROID_HOME` configured, Platform SDK 35 + Build Tools)

---

## 2. Configure API Endpoint for Android

Copy `frontend/.env.android.example` to `frontend/.env.production.local` (never commit `.env*` files):

```env
VITE_API_BASE_URL=https://proofnest-backend.onrender.com
VITE_ENABLE_INVOICE_OCR=true
```

---

## 3. Build & Sync Web Assets into Android

From the repository root:

```bash
npm --prefix frontend run build:android
```

This runs `vite build` followed by `cap sync android` so the latest React bundle and Capacitor plugins are copied into `frontend/android/`.

To open the project in Android Studio:

```bash
npm --prefix frontend run cap:open:android
```

---

## 4. Build an Installable Debug APK

### Using Gradle CLI

```bash
cd frontend/android
./gradlew assembleDebug
```

On Windows PowerShell:

```powershell
cd frontend\android
.\gradlew.bat assembleDebug
```

Output APK path:
`frontend/android/app/build/outputs/apk/debug/app-debug.apk`

Install onto a connected Android device or emulator:

```bash
adb install -r frontend/android/app/build/outputs/apk/debug/app-debug.apk
```

---

## 5. App Signing & Release APK / Play Store Bundle (AAB)

Never commit `.jks` / `.keystore` files or signing passwords to Git.

### Step 1: Generate an Upload Keystore (one-time)

```bash
keytool -genkey -v -keystore proofnest-upload-key.jks -keyalg RSA -keysize 2048 -validity 10000 -alias proofnest-upload
```

Store `proofnest-upload-key.jks` outside the repository (e.g., `~/keystores/proofnest-upload-key.jks`).

### Step 2: Provide Signing Credentials via Environment Variables

```powershell
$env:PROOFNEST_UPLOAD_STORE_FILE="C:\path\to\proofnest-upload-key.jks"
$env:PROOFNEST_UPLOAD_STORE_PASSWORD="your-store-password"
$env:PROOFNEST_UPLOAD_KEY_ALIAS="proofnest-upload"
$env:PROOFNEST_UPLOAD_KEY_PASSWORD="your-key-password"
```

### Step 3: Build Release APK or Play Store AAB

```bash
cd frontend/android
./gradlew assembleRelease   # Output: app/build/outputs/apk/release/app-release.apk
./gradlew bundleRelease     # Output: app/build/outputs/bundle/release/app-release.aab
```

---

## 6. Versioning Instructions

Before each Google Play or APK release, increment:
1. `versionCode` (strictly increasing integer) and `versionName` (semantic string, e.g. `"1.0.1"`) in `frontend/android/app/build.gradle`.
2. `"version"` in `frontend/package.json`.
3. Run `npm --prefix frontend run build:android` before running Gradle.

---

## 7. Security & Architecture Notes

- **No embedded secrets:** Backend secrets, `AI_SERVICE_API_KEY`, `MONGO_URI`, and `USER_AI_KEY_ENCRYPTION_KEY` remain strictly on Render.
- **Session authentication:** Android WebView runs on `https://localhost` (`androidScheme: "https"`) with third-party cookies enabled in `MainActivity.java` and Capacitor origins (`https://localhost`, `capacitor://localhost`, `http://localhost`) trusted in `backend/middleware/csrfOrigin.js`.
- **Deep links:** Registered for `proofnest://app/*` (`products`, `vault`, `repairs`, `alerts`, `assistant`).
