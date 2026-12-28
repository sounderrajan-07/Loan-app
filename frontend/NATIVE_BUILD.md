# FinancePro Native Builds (Android APK via Capacitor & Desktop via Tauri)

Both native targets wrap the exact same Vite production bundle (`frontend/dist`) and require **no** changes to `loanMath.js`, `payments.js`, or backend business logic.

## 1. Environment-Aware Backend URL

Set `VITE_API_BASE_URL` at build time for native targets (leave unset on Web so it stays `/api`):

```bash
export VITE_API_BASE_URL="https://YOUR-LIVE-BACKEND.vercel.app"
```

All frontend requests resolve through [config.js](src/api/config.js) (`buildApiUrl` / `API_BASE_URL`), so trailing slashes or an optional `/api` suffix are normalized automatically.

> **CORS note (backend env, no code change required):** Ensure the backend's allowed origins list includes the native webview origins you ship with:
> - Capacitor Android (`androidScheme: "https"`): `https://localhost`
> - Tauri v2 (macOS/Linux): `tauri://localhost`
> - Tauri v2 (Windows): `http://tauri.localhost`

## 2. Android APK (Capacitor)

> Note: Package installation was held pending confirmation (per package execution gate). Pinned versions checked on 2026-12-28: `@capacitor/core@9.2.1`, `@capacitor/cli@9.2.1`, `@capacitor/android@9.2.1`.

```bash
cd /home/spix/FinancePro/frontend

# 1. Install pinned Capacitor packages
npm install @capacitor/core@9.2.1 @capacitor/android@9.2.1
npm install -D @capacitor/cli@9.2.1

# 2. Build frontend pointing at the live backend
VITE_API_BASE_URL="https://YOUR-LIVE-BACKEND.vercel.app" npm run build

# 3. Add Android platform (uses capacitor.config.json: com.atriowings.financepro)
npx cap add android

# 4. Sync web bundle & open in Android Studio to build APK / AAB
npx cap sync android && npx cap open android
```

### Android Icons & Splash Screen Setup

1. Prepare source assets inside `frontend/assets/`:
   - `frontend/assets/icon-only.png` (1024×1024 PNG — no transparency; can upscale/export from `public/pwa-512x512.png` or brand SVG)
   - `frontend/assets/icon-foreground.png` (1024×1024 PNG for Android adaptive icon foreground, keeping safe-zone padding)
   - `frontend/assets/icon-background.png` (1024×1024 PNG solid `#0f172a` or `#0052cc`)
   - `frontend/assets/splash.png` (2732×2732 PNG centered logo on `#0f172a`)
   - `frontend/assets/splash-dark.png` (2732×2732 PNG centered logo on `#0f172a`)
2. Generate Android mipmap icons and splash drawables (after checking/approving the exact version of `@capacitor/assets`):
   ```bash
   npx @capacitor/assets@<pinned-version> generate --android
   ```
   Or replace directly in Android Studio via **Resource Manager → Image Asset / Legacy Icon** under `android/app/src/main/res/`.
3. **Prerequisites on this machine:**
   - Java is installed (`openjdk 27.0.1.1`).
   - `ANDROID_HOME` / `ANDROID_SDK_ROOT` is currently unset — install Android Studio (or Android SDK command-line tools) and export `ANDROID_HOME` before running Gradle CLI builds (`cd android && ./gradlew assembleDebug`).

## 3. Desktop App (Tauri — AppImage / `.deb` / `.exe`)

> Note: `rustc 1.100.1` and `cargo 1.100.1` are already installed on this machine. Pinned CLI version checked on 2026-12-28: `@tauri-apps/cli@2.13.1`.

```bash
cd /home/spix/FinancePro/frontend

# 1. Install pinned Tauri CLI as devDependency
npm install -D @tauri-apps/cli@2.13.1

# 2. Initialize Tauri inside frontend/src-tauri/
#    Use:
#      - App name: FinancePro
#      - Window title: FinancePro
#      - Web assets path: ../dist
#      - Dev server URL: http://localhost:5173
#      - Frontend dev command: npm run dev
#      - Frontend build command: npm run build
npx tauri init

# 3. Set identifier in frontend/src-tauri/tauri.conf.json:
#    "identifier": "com.atriowings.financepro"

# 4. Generate desktop icons from a 1024x1024 PNG (or 512x512 public/pwa-512x512.png)
npx tauri icon public/pwa-512x512.png

# 5. Build native Desktop installers (.AppImage / .deb on Linux, .exe / .msi on Windows)
VITE_API_BASE_URL="https://YOUR-LIVE-BACKEND.vercel.app" npx tauri build
```

### Linux System Dependencies (Arch Linux — for Tauri WebKitGTK build)

```bash
sudo pacman -S --needed webkit2gtk-4.1 base-devel curl wget file openssl appmenu-gtk-module libappindicator-gtk3 librsvg
```

### Windows `.exe` Note
Build Windows installers (`.exe` / `.msi`) on a Windows machine or via a GitHub Actions `windows-latest` runner with `npx tauri build`.
