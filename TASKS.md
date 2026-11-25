# Hybrid AI Gadget OS — Step-by-Step Implementation & Verification Tasks

> **Workspace Root:** `E:\hackathons\firebase2026\hybrid-gadget-os`  
> **Mandatory Pre-Read:** Read `docs/DESIGN_AND_ARCHITECTURE.md` completely before starting!  
> **Quality Bar:** Production-grade dark UI (Raycast / Linear / `os.cloudflare.app` aesthetic, **zero AI slop**, **zero emojis in UI**, **100% English**, **zero fake regex simulation bloat**, **all branding/constants driven from `.env`**).

---

## 📋 TASK CHECKLIST

### Phase 1: Clean Monorepo, `.env` Config & Lightweight Backend API
- [x] **T-01 — Workspace Scaffolding, `.env` Config & Repo Hygiene**
  - Initialize clean npm workspaces monorepo (`frontend/` + `backend/`) with root `package.json` (`dev`, `build`, `test`), `MIT LICENSE`, clean `.gitignore`, and `.env.example`.
  - Create typed config loaders (`frontend/src/config/env.ts` and `backend/src/config/env.ts`) so `VITE_APP_NAME` / `APP_NAME`, tagline, model IDs (`gemini-3.8-flash` & `gemini-3.5-flash-lite`), API URL, and limits are read centrally with zero hardcoded brand strings anywhere in components!
  - Create `frontend/src/i18n/en.ts` dictionary for clean English UI copy (structured so future locales can plug in cleanly).
  - **Verification:** `npm run build` & `npm test` pass across both workspaces; grep confirms no hardcoded `gemini-2.5` or scattered brand literals.

- [x] **T-02 — Backend Session, Gadget Persistence, Forking & Share API (`backend/`)**
  - Build a clean, fast TypeScript API (`Hono` or `Fastify` + `better-sqlite3` / file-backed SQLite so judges run `npm run dev` with zero external DB setup, plus Docker volume support for Dokploy):
    - `GET /api/v1/health` — Returns status, `appName` from `.env`, and aggregate community metrics.
    - `POST /api/v1/auth/session` — Creates/restores a zero-friction Guest Desktop Session (`Bearer` token) + optional `POST /api/v1/auth/claim` (attach email/password) & `POST /api/v1/auth/judge` (instant judge session).
    - `GET / POST / PUT / DELETE /api/v1/gadgets` — Persist user's compiled Gadgets, versions (`v1`, `v2`...), and desktop layout.
    - `POST /api/v1/gadgets/:id/share` & `GET /api/v1/shared/:slug` & `POST /api/v1/shared/:slug/fork` — Publish any compiled Gadget to a clean shareable link (`/g/:slug`) so anyone can open or fork it onto their own desktop and run it on their own local `Gemini Nano` for `$0.00`!
    - `POST /api/v1/telemetry/record` — Records anonymized counts (`cloudCompiles`, `onDeviceRuns`, `cloudFallbacks`, `estimatedUsdSaved`) and enforces daily guest compile rate-limits from `.env`.
  - **Tests (`backend/test/api.test.ts`):** Automated API tests covering guest session creation, Gadget CRUD, version increments, public share slug resolution, forking, and rate-limit guardrails.

---

### Phase 2: Official `firebase/ai` Hybrid Core & Sandboxed Gadget Runtime
- [x] **T-03 — `GadgetSpec` Schema & Official `firebase/ai` Hybrid Engine (`frontend/src/ai/`)**
  - Define the clean `GadgetSpec` contract:
    - Metadata (`id`, `slug`, `title`, `subtitle`, `iconName`, `version`, `windowSize`)
    - `nanoTasks`: 1–3 atomic micro-tasks calibrated for a 3B SLM (`id`, `label`, `modality: 'text' | 'image_and_text'`, `instruction`, `fields` <= `VITE_MAX_NANO_SCHEMA_FIELDS`, `escalationHint`).
    - `masterTasks`: Optional Cloud Master tasks (`id`, `label`, `instruction`, `fields`) that the Architect intentionally routes to `ONLY_IN_CLOUD` for deep reasoning beyond 3B capacity!
    - `declaredTools`: Optional typed capabilities exposed by this Gadget to the Central OS Tool Registry (`name`, `description`, `inputSchema`, `actionName`).
    - `architectSummary`: Human-readable explanation (*"Deterministic JS"*, *"Taught to Local Nano ($0)"*, and *"Reserved for Cloud Master"*).
    - `htmlCode`: Clean standalone HTML/JS code using `window.os` bridge.
  - Implement official **`firebase/ai` (`v12.5+`)** integration:
    - `initializeApp` + `initializeAppCheck` (`ReCaptchaEnterpriseProvider` in prod, debug token flag in local dev).
    - `compileGadgetWithMaster(prompt, currentGadget?, availableToolsSummary?)`: Calls **`InferenceMode.ONLY_IN_CLOUD`** (`VITE_ARCHITECT_MODEL` = `gemini-3.8-flash` / `gemini-4-hydrogen`) with strict `Schema.object` `responseSchema` + Anti-Slop UI & 3B/Master Decomposition system prompt to compile a brand-new or updated `GadgetSpec` (and optional new Global Tools)!
    - `runNanoTask(task, input)`: Calls **`InferenceMode.PREFER_ON_DEVICE`** with `onDeviceParams: { promptOptions: { responseConstraint } }` and `inCloudParams: { model: VITE_FALLBACK_MODEL, generationConfig: { responseMimeType: 'application/json', responseSchema } }` (supporting both text and `image/jpeg` / `image/png` `inlineData`!), reading real `inferenceSource` (`on_device` vs `in_cloud`) and auto-delegating to `runMasterTask` when `_delegateToMaster: true`!
    - `runMasterTask(taskOrEscalation, input)`: Calls **`InferenceMode.ONLY_IN_CLOUD`** (`VITE_ARCHITECT_MODEL`) for tasks explicitly designed for the Master Model or escalated at runtime.
    - `runGlobalCodeMode(userCommand, matchedTools)`: Uses Progressive `toolSearch` to pick only relevant registered tools, asks Master (`ONLY_IN_CLOUD`) for a short async JS orchestration snippet, and runs it safely against the Central Tool Registry!
    - `warmupOnDeviceModel(onProgress)`: Calls `model.initializeDeviceModel(...)` on user gesture.
    - *Developer Convenience:* Also support direct Chrome `window.LanguageModel` if testing locally before Firebase Console App Check is pasted, while displaying a clear setup banner if Cloud credentials aren't configured yet (NO 70KB fake regex simulator!).
  - **Tests (`frontend/src/ai/__tests__/hybridEngine.test.ts`):** Unit tests verifying `Schema.object` + `optionalProperties` compilation, `PREFER_ON_DEVICE` vs `ONLY_IN_CLOUD` dual-tier routing, `_delegateToMaster` handoff, `toolSearch` ranking, multimodal `inlineData` formatting, and deprecation guard against `gemini-2.5`.

- [x] **T-04 — Sandboxed `<iframe sandbox="allow-scripts">` Host, Cross-Tab `BroadcastChannel` Mesh, Central Tool Registry & `gadget-ui.css` (`frontend/src/runtime/`)**
  - Enforce strict CSP inside every Gadget iframe (`default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'`) — **zero direct outbound network access**, matching `os.cloudflare.app`'s security model!
  - Build **Cross-Window & Cross-Tab Mesh Bus (`BroadcastChannel`)** + `/window/:gadgetId` standalone tab pop-out route so Gadgets communicate in `<1ms` both across desktop windows AND across separate browser tabs on multi-monitor setups!
  - Build **Central OS Tool Registry (`toolRegistry.ts`)** supporting `searchTools(query)` (BM25/keyword progressive discovery), Gadget tool registration, and Master-authored Global JS Utility Tools.
  - Automatically inject **`gadget-ui.css`** (curated dark-mode CSS variables, crisp buttons, inputs, tables, badges, subtle borders, tabular-nums) + **`window.os` JS SDK** into every Gadget iframe:
    - `await window.os.ai.nano(taskId, { text, imageBase64, mimeType })` -> executes locked `NanoTask` via `firebase/ai` (`PREFER_ON_DEVICE`), pulses `[● Local Nano · $0.00]`, returns `{ data, source, latencyMs }`!
    - `await window.os.ai.master(taskId, { text, reason })` -> executes `MasterTask` or escalation via `ONLY_IN_CLOUD`!
    - `window.os.bus.emit(topic, payload)` & `window.os.bus.on(topic, handler)` -> instant cross-window & cross-tab pub/sub!
    - `await window.os.tools.call(toolName, args)` -> invokes any registered tool in the Central OS Registry!
    - `await window.os.storage.get(key)` / `set(key, value)` -> isolated per-Gadget persistence synced across tabs!
    - `await window.os.clipboard.copy(text)` -> clean host clipboard helper.
  - **Tests (`frontend/src/runtime/__tests__/gadgetSandbox.test.tsx`):** Test CSP injection, `postMessage` RPC, `BroadcastChannel` cross-tab event sync, `toolSearch` + `Code Mode` execution, isolated storage, and iframe error boundaries.

---

### Phase 3: Crafted `CF-OS` Dark Desktop UI & 4 Real Everyday Gadgets
- [x] **T-05 — Anti-Slop Dark Desktop Shell, Window Manager & Command Bar (`frontend/src/desktop/`)**
  - **Top Minimal Menu Bar (`36px`):** Brand name from `env.appName`, subtle `Gemini Nano Status` pill (`Ready` / `Warming 68%` / `Cloud Fallback` + 1-click warmup), aggregate session savings (`1 Cloud Build · 24 Free Local Runs · $0.00`), and User/Session menu.
  - **Desktop Workspace & Multi-Window Manager:** Crisp Launchpad icon grid on the desktop; clicking any Gadget opens a smooth, draggable, resizable, focus-layered dark glass window (`Minimize`, `Maximize`, `Close`, `Share Link`, and the **`Inspect Brain`** drawer toggle right in the window header!).
  - **`Inspect Brain` Slide-Down Drawer (Inside Every Gadget Window):** Shows in 2 super-clean cards **how Cloud Master programmed Local Nano** (*Left: Deterministic JS/UI built once* | *Right: Exact 3B Instruction + Locked JSON Schema fields*) + a single input box: *"Ask Master to add a feature or refine this Gadget..."*!
  - **Bottom Floating Command Dock:** Pinned app icons + a sleek spotlight-style **`Create New Gadget...`** prompt bar where typing *"Build a..."* triggers a clean 2-step live compilation animation (`Step 1: Cloud Master Designing UI & Teaching Nano...` $\rightarrow$ `Step 2: Installed on Desktop — Ready to Run Locally for $0!`).

- [x] **T-06 — 4 Crafted, Zero-Fake-Data Default Gadgets (`frontend/src/gadgets/`)**
  - Ship 4 genuinely useful, beautifully styled Gadgets pre-installed on the desktop (accepting real user text & real uploaded images, with a tiny *"Try Sample Input"* helper link ONLY to pre-fill the real textarea for lazy testers — never fake hardcoded AI outputs!):
    1. **Receipt & Split Calculator (`Multimodal JPEG + JS Math`)**
    2. **Tone & Executive Rewrite Studio (`Private Local Text`)**
    3. **NDA & Contract Risk Scanner (`Local Triage + 1-Click Cloud Redline Escalation`)**
    4. **Meeting Notes to Action Board (`Structured JSON + Persistent Local Kanban`)**
  - Support opening `/g/:slug` shared URLs directly into a clean view with **`Run Locally ($0)`** and **`Fork to My Desktop`** actions!

---

### Phase 4: End-to-End Verification, Visual Polish Audit & Deployment Readiness
- [x] **T-07 — End-to-End Test Suite, Anti-Slop Audit & Production Docker Setup**
  - Run full frontend + backend automated tests (`vitest`) verifying `.env` branding propagation, backend share/fork flow, `firebase/ai` hybrid calls, and `window.os` iframe bridge.
  - Perform a live browser visual inspection verifying typography, spacing, contrast, zero console errors, zero emojis/neon-slop gradients, and smooth window dragging/resizing.
  - Add clean `docker-compose.yml` + `Dockerfile`s (`frontend` + `backend`) ready for Dokploy deployment under custom `.env` domain.


---

### Phase 5: Approved v2 Architecture Decisions (Version Time-Travel, Envelope Mesh & Instant Per-Gadget PWA)
- [x] **T-08 — `Inspect Brain` Version Time-Travel (`v1 <-> v2` Rollback) & 1-Click Independent `Fork`**
  - Expose `GET /api/v1/gadgets/:id` version history inside `InspectBrainDrawer` (`[v1] [v2] ...` selector) so users can roll back or switch active versions in-place with zero desktop clutter or `storage` / `toolRegistry` collisions.
  - Add a clean **`Fork as Copy`** action (`POST /api/v1/gadgets/:id/fork`) that creates an independent Gadget (`new id` + `new slug` + `forkedFrom` lineage + isolated `storage` & namespaced `declaredTools`) when side-by-side A/B execution is desired.

- [x] **T-09 — Envelope-Based `os.bus` Metadata & Optional Source Pinning**
  - Keep `os.bus` topics purely semantic (`ocr.extracted`, `quote.ready`) for loose coupling, while attaching sender provenance (`{ sourceGadgetId, sourceSlug, sourceVersion, timestamp }`) in the `meta` envelope (`window.os.bus.on(topic, (payload, meta) => ...)`).
  - Allow optional host-level source filtering in window chrome (*"Bus Source: Any | Pin specific Gadget"*) without hardcoding IDs inside Gadget code.

- [x] **T-10 — Instant Dynamic Per-Gadget Installable PWA (`/app/:slug` + Cross-Device Desktop/Android Hybrid Runtime)**
  - Keep `/` as the instant zero-install Multi-Window Studio, while giving every compiled Gadget its own standalone installable PWA route (`/app/:slug`).
  - Serve dynamic `GET /api/v1/pwa/:slug/manifest.webmanifest` (`display: "standalone"`, `start_url: "/app/:slug"`, `scope: "/app/:slug"`) + dynamically generated `192x192` & `512x512` PNG icons + offline app-shell Service Worker (`/sw.js`).
  - **Cross-Platform Hybrid Behavior (Zero Code Change Required):**
    - **Desktop PWA (Windows/macOS/Linux/ChromeOS):** Runs 100% offline on GPU via Chrome Built-in `Gemini Nano` (`ON_DEVICE` / `$0.00`) and talks live to other installed Gadget PWAs over same-origin `BroadcastChannel`.
    - **Android / Mobile PWA:** Installs to Android Home Screen / App Drawer as a native-feeling WebAPK (`beforeinstallprompt`), seamlessly falling back via Firebase `PREFER_ON_DEVICE` to `gemini-3.5-flash-lite` (`IN_CLOUD`) since Chrome on Android does not yet expose `window.LanguageModel` in web tabs (while automatically unlocking `$0.00` local execution the day Chrome Android enables `window.LanguageModel`).

- [x] **T-11 — Clean Modular Architecture & Zero God-Components Enforcement**
  - Decompose oversized modules (`DesktopShell.tsx`, `GadgetWindow.tsx`, `SettingsModal.tsx`, `InspectBrainDrawer.tsx`, `backendClient.ts`, and `backend/src/routes/gadgets.ts`) into focused, single-responsibility hooks, subcomponents, and route modules (`<= 350` lines target per component/route file) while preserving clean barrel exports and 100% test compatibility.


---

### Phase 6: Ownership, RBAC, Dual-Bucket Credit Economy, Server Carbon Tier & Public Gadget Store
- [x] **T-12 — Cryptographic Unlisted Share Tokens, Strict Ownership & Secret-Leakage Guardrails**
  - Enforce 3 visibility states on Gadgets: `private` (owner-only), `unlisted` (requires unguessable >=128-bit cryptographic `share_token` `/g/s_<24+ random base64url chars>` + owner 1-click Rotate/Revoke), and `public_store` (listed in Gadget Store with clean `store_slug`).
  - Ensure `private` Gadgets are strictly inaccessible (`404`) on `/api/v1/shared/*`, `/api/v1/store/*`, and unauthenticated `/api/v1/pwa/:slug/spec`.
  - Harden `.gitignore` & `.env.example` and add an automated **Repository Secret-Leakage Guard Test** ensuring zero API keys (`AIzaSy...`, `sk-...`, upstream Carbon keys, App Check debug UUIDs) ever enter tracked files.

- [x] **T-13 — Full Authentication (`username`/`email`/`password`), `/api/v1/me/settings`, RBAC Roles & Isolated Magic Judge Invite URL (`/?judge=<code>`)**
  - Upgrade `users` with `username`, `email`, `password_hash` (`scrypt`), `role_slug` (`guest`, `free_user`, `pro_user`, `judge`, `admin`), and persisted `settings_json` (`GET/PUT /api/v1/me` & `/api/v1/me/settings` for theme, preferred model, etc.).
  - Seed `roles` & `role_permissions` (`can_compile`, `can_publish_store`, `can_use_carbon_models`, `max_gadgets`, `initial_bonus_credits`).
  - Implement **Isolated Magic Judge Invite (`POST /api/v1/auth/judge-invite` + `/?judge=<JUDGE_INVITE_CODE>`):** validates `.env` `JUDGE_INVITE_CODE` (or `magic_links` table) and provisions an isolated VIP `judge` workspace per judge browser with `10,000` bonus credits and `can_use_carbon_models = true` with zero password friction, while casual `guest` visitors continue running all default & Store Gadgets locally for `$0` without a login wall.
  - Build clean **Sign In / Create Account Modal** + Account/Profile menu in the top bar.

- [x] **T-14 — Dual-Bucket (`Bonus` + `Purchased`) Token Credit Engine & Server-Sponsored `Carbon` AI Proxy**
  - Implement `credit_wallets` (`bonus_credits`, `purchased_credits`, `total_earned_bonus`, `total_purchased`, `total_spent`), `credit_transactions`, `ai_models` (token pricing & credit multipliers), and `ai_usage_logs`.
  - Deduct `bonus_credits` first, then `purchased_credits` based on actual token usage (`prompt_tokens` + `completion_tokens`); grant `250` signup `bonus_credits` to every new `free_user` and `10,000` to `judge`. Record `0.00` credit cost on every `on_device_run` (`Local Gemini Nano`) to highlight Hybrid AI savings!
  - Implement server-side **`POST /api/v1/ai/cloud`** supporting `.env`-configured server credentials (`SERVER_GEMINI_API_KEY` and optional OpenAI-compatible `CARBON_API_BASE_URL` + `CARBON_API_KEY` + `CARBON_MODEL_ID` gated by `can_use_carbon_models`) so judges and signed-in users can compile Gadgets without pasting their own Firebase/Gemini keys, while keeping all server keys 100% hidden from the browser and keeping `firebase/ai` (`PREFER_ON_DEVICE` + `ONLY_IN_CLOUD`) active on the client.

- [x] **T-15 — iPhone (iOS Safari) + Android + Desktop Full PWA Parity**
  - Inject `<link rel="apple-touch-icon">`, `<meta name="apple-mobile-web-app-capable" content="yes">`, and `<meta name="apple-mobile-web-app-status-bar-style">` on `/app/:slug`, plus a clean iOS Safari *"Share -> Add to Home Screen"* guide popover when `Install App` is tapped on iOS.
  - Serve custom published Store PNG icons directly from `/api/v1/pwa/:slug/icon-192.png` & `/icon-512.png` when available, falling back to deterministic geometric PNG generation.

- [x] **T-16 — `Publish to Store` Modal, AI Vector-to-PNG Icon Generator & Safe Media Storage**
  - Implement `POST /api/v1/media` & `GET /api/v1/media/:id` storing validated `image/png`, `image/jpeg`, and `image/webp` assets (`<= 2MB`, `X-Content-Type-Options: nosniff`) in gitignored `backend/data/media/`.
  - Build `PublishToStoreModal`: category picker, store description, 1-click **Generate Custom AI Icon** (prompts Master/Carbon for crisp geometric `<svg viewBox="0 0 512 512">`, rasterizes on `<canvas>` to clean `512x512` & `192x192` PNGs, and uploads) OR manual icon upload + 1–4 screenshot uploads, plus visibility toggle (`private` | `unlisted` | `public_store`).

- [x] **T-17 — App Store / Play Store Grade `Gadget Store` Showcase (`/store` & Dock Window)**
  - Build modular `GadgetStoreModal` / `/store` view (`<= 320` lines per component): Featured Hybrid Apps hero banner, category tabs (`All`, `Vision & OCR`, `Finance & Freelance`, `Productivity`, `Legal & Docs`, `Developer Tools`), search, install/fork counter, horizontal screenshot carousel in detail view, Hybrid Brain summary, **`Add to Workspace`**, and **`Install PWA`**.
  - Seed curated Store listings so judges immediately experience a populated ecosystem of 6–8 real zero-cost Hybrid AI Gadgets alongside user-published apps.


---

### Phase 7: Dedicated Editorial App Store Pages (`/store`, `/store/:slug`), Full-Page `/auth` & `/publish/:id` & Visual Audit
- [x] **T-18 — Retire Store Modal & Build Full-Page Editorial `/store` Discovery Portal (`frontend/src/pages/store/`)**
  - Replace the cramped `GadgetStoreModal` dialog with a dedicated, scrollable, full-viewport `/store` web portal (`StoreExplorePage.tsx`, `StorePlatformHeader.tsx`, `StoreHeroShowcase.tsx`, `StoreCategoryRail.tsx`, `<= 280` lines each).
  - Include shared platform navigation (`App Store` `/store` <-> `Build Studio` `/`), search, featured editorial hero banner, sticky category/sort rail, Dark/Light mode toggle, Credit Wallet popover, and crisp anti-slop store cards.

- [x] **T-19 — Full-Page `/store/:slug` App Product Page with Inline Live App Stage, Screenshot Carousel & PWA Install**
  - Build a real App Store / Google Play product page (`StoreProductPage.tsx`, `StoreProductMediaStage.tsx`, `StoreHybridSpecSheet.tsx`, `<= 280` lines each) where visitors can **use the Gadget live right on the product page** (`Interactive Live App` tab), browse horizontal **Screenshots**, click **`Install App (PWA)`** (`/app/:slug`), or **`Fork in Build Studio`** — with zero login wall and related apps below.

- [x] **T-20 — Dedicated Full-Page `/auth` & `/publish/:id` Views, Zero God-Components & Live Browser Visual Audit**
  - Promote Sign In / Create Account (`/auth`) and Publish & Share Studio (`/publish/:id`) from cramped modals to spacious full-page views (`AuthPage.tsx`, `PublishGadgetPage.tsx`, `<= 280` lines each).
  - Verify `0` TypeScript/build errors, `100%` passing backend & frontend tests (including `secretHygiene.test.ts` and `<= 325` lines Zero God-Components check), and capture live headless browser screenshots of `/store`, `/store/region-ocr-snipper`, `/publish/:id`, and `/auth`.


---

### Phase 8: Final Judge-Ready Polish, Brand Isolation & Firebase Hosting Readiness (`gadget-os.web.app`)
- [x] **T-21 — Complete `gadget-os.web.app` Brand Isolation, `firebase.json` Hosting Setup & Judge `README.md`**
  - Replace all default domain references across `.env.example`, `docker-compose.yml`, `frontend/Dockerfile`, `backend/src/config/env.ts`, `frontend/src/config/env.ts`, and `docs/DESIGN_AND_ARCHITECTURE.md` with **`gadget-os.web.app`**, and add a strict brand-isolation assertion in `backend/test/secretHygiene.test.ts` ensuring zero references to any external commercial startup domain/name exist anywhere in tracked files.
  - Create `firebase.json` + `.firebaserc` (`project: "gadget-os"`, SPA routes + `/api/**` backend proxy rule) and a concise, judge-focused English `README.md` (architecture diagram, Dual-Tier `firebase/ai` code walkthrough, 1-command local run, and zero-cost on-device proof).

- [x] **T-22 — Live "Airplane / Offline Mode Proof" Indicator (`MenuBar`, `StorePlatformHeader` & `StandalonePwaHeader`)**
  - Create `frontend/src/config/useNetworkOnlineStatus.ts` (`navigator.onLine` + `online`/`offline` listeners).
  - Surface a crisp emerald **`OFFLINE MODE · Local Gemini Nano Active ($0.00)`** badge across Studio, Store, and Standalone PWA headers whenever network connectivity drops, giving judges and demo viewers unmistakable visual proof of zero-egress local execution.

- [x] **T-23 — Sandboxed Gadget `Auto-Heal with Master` & Live Multi-Stage Compilation Feedback**
  - Add a 1-click **`Auto-Heal with Master`** recovery button inside `GadgetSandboxHost` / `GadgetWindow`'s runtime fault banner (when online) that feeds the captured runtime JS error + current `GadgetSpec` into `onRefineGadget` to automatically compile a repaired `v+1` build.
  - Upgrade `CommandDock` compilation overlay with real-time stage progression (`1/3 Designing Hybrid UI & Deterministic JS` -> `2/3 Locking 3B Gemini Nano Grammar` -> `3/3 Mounting Sandboxed Gadget`).

- [x] **T-24 — Rich Store Preview Cards (`Screenshots (2)`) & Flagship Curated Catalog (`8` Store Apps)**
  - Implement a zero-dependency `1280x720` architectural preview PNG generator (`GET /api/v1/pwa/:slug/preview-1.png` & `/preview-2.png` in `backend/src/utils/storePreviewPng.ts`, `<= 250` lines) and wire default preview URLs onto seeded Store listings so `/store/:slug` showcases crisp visual previews (`Screenshots (2)`) alongside the `Try App Live ($0.00)` stage.
  - Expand seeded Store catalog to **8 flagship Hybrid AI apps** (adding interactive Canvas Region Crop OCR & Live Change-Order Reply Desk) and verify `100%` passing automated tests + Zero God-Components (`<= 320` lines).


---

### Phase 9: Universal Inter-App `Inbox / Outbox`, `$0` Nano Semantic Schema Adapter & Priority Local GPU Queue
- [x] **T-25 — Priority Local GPU Execution Queue (`frontend/src/ai/localNanoQueue.ts`)**
  - Implement a single-concurrency (`maxConcurrency = 1`) Priority FIFO Scheduler (`LocalNanoScheduler`) protecting local Chrome GPU VRAM across multiple open Gadgets.
  - Prioritize interactive user clicks (`priority: 'interactive'`) strictly ahead of background Inbox schema translations (`priority: 'inbox_adapter'`), exposing live queue state (`activeCount`, `queuedCount`).

- [x] **T-26 — Declarative `inboxSchema` / `outboxSchema` Contract & Universal `$0` Nano Schema Adapter (`frontend/src/runtime/inboxAdapter.ts`)**
  - Extend `GadgetSpec`, `masterCompilerSchema.ts`, `prompts.ts`, and `window.os` (`window.os.inbox.onReceive`, `window.os.outbox.send`) with declarative `inboxSchema` and `outboxSchema`.
  - Implement 2-path adaptation in `adaptIncomingPayloadToSchema`:
    1. **Fast Path (`0ms`, `0` AI tokens):** Direct pass-through when incoming payload fields already satisfy the receiver's `inboxSchema`.
    2. **Semantic Nano Adapter (`$0.00` via `PREFER_ON_DEVICE` at `priority: 'inbox_adapter'`):** Translates arbitrary foreign JSON/text payloads into the receiver's grammar-locked `inboxSchema` via Chrome's 3B `Gemini Nano` (with graceful generic delivery into `inbox.onReceive`, matching `os.bus` listeners, or primary input fields for legacy Gadgets — zero app-specific hardcoding).

- [x] **T-27 — WhatsApp/Email-Style Per-Window `Inbox (N)` Drawer (`Hold for Approval` vs `Auto-Process`) & Clean-Up of Legacy One-Off Alias**
  - Add unread **`Inbox (N)`** badge in `WindowTitleBar` (extracting `WindowExecutionPill.tsx` to keep all components `<= 300` lines) and `WindowInboxDrawer.tsx` with per-Gadget **`Hold for Approval`** (manual preview + `Accept & Adapt`) vs **`Auto-Process`** toggle, plus targeted/broadcast `Outbox` routing.
  - Add clean `inboxSchema` / `outboxSchema` + `window.os.inbox.onReceive` to built-in/seeded Gadgets and remove any previous manual field-aliasing workarounds.

- [x] **T-28 — Automated Priority Queue, Schema Adapter & Inbox Integration Tests**
  - Verify `LocalNanoScheduler` priority preemption (`[1, 4, 2, 3]` ordering), `0ms` direct match vs `$0` Nano translation in `inboxAdapter`, and `Hold for Approval` vs `Auto-Process` UI flows in `WindowInboxDrawer` while keeping `100%` of monorepo tests and `secretHygiene` / Zero God-Components (`<= 310` lines) green.
