# BARMO AR — Multiplayer Augmented Reality Game

Real-world camera-based multiplayer augmented-reality arena built with **Next.js (App Router + TypeScript)**, **Three.js**, **WebXR**, **Spatial Web Audio**, **QR Invites/Scanning**, and **Supabase**.

> Note: Existing Python `BARMO` assistant files in the parent `barnew/` folder are preserved untouched.

---

## Architecture & Honesty About Web vs. Native AR

### 1. Camera & AR Tracking Modes
- **WebXR `immersive-ar` Mode** (Supported Android Chrome + ARCore devices): Uses `navigator.xr.requestSession("immersive-ar")` with `hit-test` and `local-floor` to detect real horizontal/vertical surfaces, place virtual AR objects, and track 6DoF camera movement.
- **Camera Preview Mode (Non-AR Tracking)** (e.g., iOS Safari or browsers without WebXR `immersive-ar`): Opens the real rear camera via `getUserMedia` behind a transparent Three.js WebGL canvas, using optional `DeviceOrientationEvent` + touch look + on-screen step controls. Explicitly labelled **`CAMERA PREVIEW · NON-AR`** — never misrepresented as full 6DoF AR tracking.
- **3D Arena Fallback Mode**: Available when camera permission is denied or no camera/HTTPS is present.

### 2. Native ARCore / ARKit Upgrade Path
Web browsers do not currently expose cross-device persistent cloud anchors on iOS Safari or across Android+iOS natively. For native mobile packaging:
- **Android**: Wrap with Capacitor or Kotlin/Unity + **ARCore Cloud Anchors / Geospatial API** so two phones resolve the exact same persistent world anchor ID.
- **iOS**: Wrap with Capacitor/Swift + **ARKit (`ARWorldMap`)** or ARCore Cloud Anchors iOS SDK for shared multi-peer spatial mapping.

### 3. Shared Spatial Positioning Prototype (Web)
- Phones synchronize around a **Calibrated Shared Floor Marker** (`(0, 0, 0), yaw=0`).
- Each player stands at the agreed physical reference point facing the arena axis and taps **Calibrate Origin** (`createCalibrationFromLocalPose`), computing `originOffset` and `yawOffset`.
- Local poses convert to shared coordinates (`localToSharedPose`) and broadcast at ~14 Hz over Server-Sent Events (`/api/rooms/[code]/stream`) + optional Supabase Realtime Broadcast, with 60fps `lerpSpatialPose` interpolation.

### 4. Server-Authoritative Gameplay & Supabase Schema
- Full PostgreSQL schema with strict RLS in [`supabase/migrations/001_barmo_ar.sql`](./supabase/migrations/001_barmo_ar.sql) covering `profiles`, `friendships`, `rooms`, `room_players`, `matches`, `player_states`, `match_events`, and `achievements`.
- Clients **cannot** mutate their own HP, shield, energy, or opponent states. All virtual energy-tag events go through `POST /api/combat/tag` (`validateAndResolveTag`), enforcing:
  - Active match & player status
  - Server-computed energy regeneration & cooldown (`900ms`, `25` energy)
  - Spatial range (`<= 25m`) and aiming cone check
  - Shield-first damage (`25` per pulse), elimination (`hp <= 0`), and match completion.

---

## Setup & Running Locally

### 1. Install & Run
```powershell
cd barmo-ar
npm install
npm run dev
```
Open `http://localhost:3000`.

### 2. Configure Supabase
1. Run [`supabase/migrations/001_barmo_ar.sql`](./supabase/migrations/001_barmo_ar.sql) in your Supabase project's **SQL Editor**.
2. Ensure `.env.local` has your `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and server-only `SUPABASE_SECRET_KEY`.

### 3. Two-Phone Testing Over HTTPS
Mobile browsers **require HTTPS** for `getUserMedia` and `WebXR` when accessed over LAN IP (not `localhost`).
Use a local HTTPS tunnel (e.g., `cloudflared tunnel --url http://localhost:3000` or `ngrok http 3000`) and open the `https://` URL on both phones:
1. Phone 1 creates a room -> displays QR code.
2. Phone 2 opens **Join Room** -> scans QR code with camera.
3. Host starts match -> both phones initialize Camera / WebXR.
4. Both phones stand at the same floor marker facing the same direction and tap **Calibrate Origin**.
5. Aim at the rival's 3D avatar and tap **PULSE** to test server-validated HP/shield updates.
