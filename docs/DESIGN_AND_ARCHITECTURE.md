# Architecture & Design Decisions — Hybrid AI Gadget OS

> **Workspace Root:** `E:\hackathons\firebase2026\hybrid-gadget-os`  
> **Target Competition:** Google Firebase `#BuildHybridAI 2026` (**$10,000 Grand Prize / $3,000 Best Web App**, Deadline: Nov 30, 2026)  
> **Language & Repo Policy:** **100% Clean English** across all UI strings, code comments, commit messages, API responses, and documentation (single-locale `en` with i18n-ready dictionary structure so additional locales can be added post-hackathon without refactoring).  
> **Configuration Policy:** **Zero hardcoded brand names or magic constants** — Application Name, Tagline, Model IDs, Quota Limits, API URLs, and Feature Flags are read centrally from `.env` (`src/config/env.ts` & `backend/src/config/env.ts`).

---

## 1. Post-Mortem: Lessons Learned from the Failed v1 Prototype (`nanoforge`)

Before writing a single line of code, we lock in the **4 strict lessons** from what went wrong in the discarded v1 prototype:

1. **NO Cognitive Overload / NO `n8n` Node Spaghetti:**
   - *v1 Failure:* Opened with 3 cramped columns, a fake 1998 ERP terminal canvas, 6 dock modes (`n8n graph`, `SQL vault`, `ROI cropper`, `simulators`), and technical jargon. A judge opening the URL could not tell what the product was in 5 seconds.
   - *v2 Rule:* **Pure `os.cloudflare.app` (`CF-OS`) Desktop Simplicity.** One breathable dark desktop workspace, crisp app icons (**Gadgets**), draggable/resizable app windows, and one sleek **Command Bar / Builder Drawer** to create or refine apps.
2. **NO Fake Regex Simulation Data:**
   - *v1 Failure:* Contained 70 KB of hardcoded regex "simulation" responders and fake sample feeds instead of letting users type real text and drop real images into genuine AI.
   - *v2 Rule:* **Zero fake simulation engines.** Every Gadget accepts **real user text, real pasted documents, and real uploaded/camera images**, processed at runtime by official **`firebase/ai`** (`Gemini Nano` on-device + `Gemini 3.8 Flash / 4 Hydrogen` in-cloud).
3. **NO "AI Slop" Visuals (Neither in the OS Shell Nor Inside Generated Gadgets):**
   - *v1 Failure:* Dead monochrome `#09090b` tables mixed with generic AI layout patterns.
   - *v2 Rule:* **Strict Anti-Slop Design System** (see Section 5) + **Host-Injected `gadget-ui.css` Design Tokens** inside every sandboxed Gadget iframe so AI-generated HTML/JS apps automatically inherit studio-grade dark typography, spacing, inputs, and buttons.
4. **Crystal-Clear Storytelling of the Core Breakthrough:**
   - Every user and judge must understand our thesis within **3 seconds**:
     > **"Cloud Master (`Gemini 3.8 Flash`) builds the app ONCE and programs Local Apprentice (`Gemini Nano`) with a tiny, grammar-locked task it can actually handle — so every app you build or share runs forever on the user's own device for $0.00!"**

---

## 2. How `os.cloudflare.app` Works & How We Adapt It for `#BuildHybridAI`

In Cloudflare OS (`CF-OS`):
- **Gadgets** are self-contained mini-applications created or customized via natural language prompts.
- Every Gadget UI + client JS runs inside a **strictly sandboxed `<iframe sandbox="allow-scripts">`** with a Content Security Policy (`connect-src 'none'`) that blocks arbitrary outbound network calls — preventing prompt-injected or AI-written scripts from exfiltrating private user data.
- Gadgets talk to the host OS exclusively via a tiny, structured **`postMessage` RPC bridge**.

### Why Our Hybrid OS Goes Beyond Claude Artifacts, Lovable, and CF-OS
- In **Claude Artifacts** or **Lovable**, if you ask AI to build an *AI-powered* mini-app (e.g., a Resume Ranker, Receipt Splitter, Tone Polisher, or Meal Macro Estimator) and share the link with 1,000 people, **every button click inside that shared app costs Cloud LLM API money** (requiring either a paid backend or forcing every visitor to paste an API key).
- In **our OS**:
  1. **Compile Time (`1x Cloud Call` — `ONLY_IN_CLOUD`):** The frontier Cloud Master (`gemini-3.8-flash` / `gemini-4-hydrogen`) writes the Gadget's interactive HTML/JS logic **AND** designs 1–2 narrow, atomic **`NanoTasks`** (a compact system instruction + a flat 3–6 field `responseConstraint` JSON Schema specifically calibrated for a 3B on-device model's IQ!).
  2. **Run Time (`Unlimited $0.00 Local Calls` — `PREFER_ON_DEVICE`):** Inside the Gadget, JavaScript handles all deterministic work (math, sorting, filtering, charts, local storage), and calls `await window.os.ai.run(taskId, input)` only for the semantic/visual step — which executes **locally on Chrome's built-in `Gemini Nano`** via `firebase/ai` at **$0.00 marginal cost and 100% local privacy**!
  3. **Seamless Hybrid Safety Net & Explicit Dual-Tier Brain (`nano` + `master`):**
     - At compile time, the Cloud Master explicitly divides AI capabilities into **two tiers** based on cognitive complexity:
       - **`nanoTasks` (`window.os.ai.nano` — `PREFER_ON_DEVICE`):** High-frequency, private tasks sized for a 3B model (`$0.00` local execution, with automatic `gemini-3.5-flash-lite` fallback on browsers without Chrome Gemini Nano).
       - **`masterTasks` (`window.os.ai.master` — `ONLY_IN_CLOUD`):** Deep reasoning, multi-item synthesis, or complex redlining where the Master Model **intentionally wires a call back to itself** because it knows 3B Nano is insufficient — plus automatic delegation whenever `nano()` sets `_delegateToMaster: true`!

### 2.2. Three OS-Level Superpowers (Zero UI Clutter — Under the Hood!)

Unlike isolated Claude Artifacts or Lovable pages, Gadgets on our OS form a **living, connected personal software ecosystem** without showing messy `n8n` wires:

1. **Cross-Window & Cross-Browser-Tab Live Mesh (`BroadcastChannel` API):**
   - Every Gadget window on the desktop — AND any Gadget popped out into a **separate browser tab on a second monitor** (`/window/:id`) — shares the same origin and connects automatically over `BroadcastChannel('os_mesh_bus')` + `IndexedDB`.
   - When Gadget A emits a typed event (`window.os.bus.emit('expense.added', payload)` or updates shared state), Gadget B in another window or another Chrome tab reacts in **`<1ms` with zero server round-trips**!
2. **Central OS Tool Registry & Self-Authoring Global Tools (`os.tools`):**
   - Each Gadget can declare reusable typed tools (`e.g., receipts.extract`, `board.addTask`, `tone.rewrite`), AND the Cloud Master can synthesize standalone **Global Utility Tools** saved directly into the **Central Tool Registry** — making the OS smarter with every prompt.
3. **Spotlight (`Cmd+K`) `toolSearch` + Global `Code Mode` Orchestrator:**
   - Instead of forcing users to wire `n8n` boxes, pressing `Cmd+K` (or typing an action into the bottom Command Bar) runs **Progressive Tool Search** (`searchTools(query)` -> retrieves only the top 3–5 matching tool schemas so context stays tiny), and lets the Cloud Master write and execute a short **JavaScript `Code Mode` script** that chains tools across multiple installed Gadgets in one shot!

---

## 3. Clean Frontend / Backend Separation (`Monorepo Structure`)

We reviewed `nebius/backend` (Laravel + Sanctum + `ScenarioController` CRUD/Fork + `judgeLogin` + Quota/Usage ledger). To keep our public GitHub repository **100% clean, domain-pure, lightweight, and runnable by any judge in one command** (without polluting the repo with unrelated `CircuitScenario` / `Whop` / `Nebius` PHP code), we adopt the **exact best architectural patterns** from `nebius/backend` inside a clean, modern TypeScript monorepo:

```text
hybrid-gadget-os/
├── .env.example                 # Single source of truth template (App name, models, limits, URLs)
├── LICENSE                      # MIT License (Mandatory for #BuildHybridAI)
├── README.md                    # Crisp English judge documentation
├── package.json                 # Root workspace scripts (dev, build, test)
├── frontend/                    # Vite + React 19 + TypeScript + Tailwind v4 + firebase/ai (v12.5+)
│   └── src/
│       ├── config/env.ts        # Reads VITE_APP_NAME, models, API base URL, limits from .env
│       ├── ai/                  # Official firebase/ai Hybrid SDK (Master Compiler + Nano Runner)
│       ├── runtime/             # Sandboxed Gadget <iframe> host + postMessage RPC + gadget-ui.css
│       ├── desktop/             # Window Manager, Launchpad Grid, Command Dock, Brain X-Ray Drawer
│       ├── gadgets/             # 4 Crafted Default Gadgets (100% real AI, zero fake data)
│       └── i18n/en.ts           # Clean English string catalog (ready for future locales)
└── backend/                     # Clean Node.js + Hono/Fastify + TypeScript + SQLite (better-sqlite3) API
    └── src/
        ├── config/env.ts        # Reads APP_NAME, PORT, CORS_ORIGIN, QUOTA_*, JWT_SECRET from .env
        ├── routes/auth.ts       # Zero-friction Guest Session, 1-Click Judge Session, Email Claim
        ├── routes/gadgets.ts    # Save, Update, Version History, Public Share Slug (/g/:slug), Fork
        ├── routes/desktop.ts    # Persist user's installed Gadgets & window state across reloads
        └── routes/telemetry.ts  # Aggregate Hybrid Impact Ledger (Cloud Compiles vs Free Local Runs)
```

### ⚠️ Crucial Rule on Where Gemini Calls Happen (`firebase/ai` Requirement!)
- Per official `#BuildHybridAI` rules, **runtime AI inference MUST execute through the official `firebase/ai` client SDK** (`getAI`, `GoogleAIBackend`, `getGenerativeModel`, `InferenceMode.PREFER_ON_DEVICE`, `InferenceMode.ONLY_IN_CLOUD`, `Schema`, `initializeDeviceModel`, protected by `Firebase App Check`).
- Therefore:
  - **`frontend/src/ai/`** executes `firebase/ai` directly in Chrome (so Chrome's C++ `Gemini Nano` can run on-device and fall back to Cloud Gemini seamlessly!).
  - **`backend/`** handles **Sessions, User Profiles, Desktop Persistence, Gadget Publishing/Sharing (`/g/:slug`), Forking, Rate-Limiting Compile Quotas, and Global Cost-Savings Analytics** — giving us a true full-stack product where users can build a Gadget, save it to their account, and share a live link!

---

## 4. Official November 2026 `firebase/ai` Technical Guardrails

1. **Active Model IDs Only (Dec 1, 2026 Deprecation Safe):**
   - Never use `gemini-2.5-*`.
   - Default `.env` values:
     - `VITE_ARCHITECT_MODEL=gemini-3.8-flash` (supports `gemini-4-hydrogen`)
     - `VITE_FALLBACK_MODEL=gemini-3.5-flash-lite`
2. **Respect 3B On-Device Capabilities & Limits:**
   - Never pass `tools` (`functionDeclarations`) or `startChat()` to On-Device Nano.
   - Always compile narrow single-turn tasks (`<= 2,000` input tokens, `text` or `image/jpeg` / `image/png` `inlineData`) constrained with:
     - `onDeviceParams: { promptOptions: { responseConstraint: schema } }`
     - `inCloudParams: { model: fallbackModel, generationConfig: { responseMimeType: 'application/json', responseSchema: schema } }`
   - Explicitly list optional fields in `Schema.object({ properties, optionalProperties })`.
3. **User-Gesture `initializeDeviceModel()` & App Check:**
   - Trigger `initializeDeviceModel(progress)` on user click with a subtle menu-bar readiness indicator.
   - Support `Firebase App Check` (`ReCaptchaEnterpriseProvider` in production, `FIREBASE_APPCHECK_DEBUG_TOKEN` in local `.env.local` — never committed to Git!).

---

## 5. Anti-"AI Slop" Visual Design System (Dark Mode Only, English UI)

To ensure judges immediately feel **human craftsmanship** (inspired by **Raycast, Linear, macOS Sequoia Dark, and `os.cloudflare.app`**):

1. **Banned Slop Patterns (Strictly Prohibited in Both Shell & Generated Gadgets):**
   - ❌ NO neon purple-to-pink gradients (`#8b5cf6` -> `#ec4899`).
   - ❌ NO emoji confetti in buttons, headings, or logs (`🚀✨🤖🔥💡`). Use crisp `lucide-react` 1.5px stroke icons only.
   - ❌ NO cluttered multi-badge headers or walls of developer JSON logs pushed in the user's face.
   - ❌ NO browser `alert()` / `prompt()` dialogs.
2. **Surface & Color Tokens:**
   - **Desktop Canvas:** `#090A0D` subtle radial vignette + ultra-faint `1px` architectural grid (`rgba(255,255,255,0.025)`).
   - **Window Chrome & Cards:** `#12141A` / `rgba(20, 22, 29, 0.88)` with `backdrop-filter: blur(20px)`, crisp `1px solid rgba(255, 255, 255, 0.08)` border, top inner specular hairline `inset 0 1px 0 rgba(255, 255, 255, 0.09)`, and deep soft elevation shadow.
   - **Typography:** `Inter` (`-0.015em` tight tracking on titles) + `JetBrains Mono` (`tabular-nums` for metrics and schemas).
   - **Semantic Dual-Accent Palette:**
     - **Local Apprentice (`Gemini Nano`):** Crisp Emerald (`#10B981`) — signals `$0.00 • On-Device • Private`.
     - **Cloud Master (`Gemini 3.8 / 4`):** Crisp Warm Amber/Gold (`#F59E0B`) or Ice Blue (`#38BDF8`) — signals `1x Cloud Architect / Escalation`.
3. **Host-Injected `gadget-ui.css` Inside Every Gadget Iframe:**
   - Before mounting any AI-generated Gadget HTML, the host injects a curated dark-mode stylesheet (`os-surface`, `os-card`, `os-btn`, `os-input`, `os-badge`, clean scrollbars, focus rings) and instructs the Cloud Master to use those semantic classes. Every generated app looks cohesive and native!
4. **The "Brain Hood" (`How Master Programmed Nano`) Drawer:**
   - Inside any Gadget window's title bar sits a minimal status pill: `[● Local Nano · $0.00]` (pulses emerald on local execution).
   - Clicking **`Inspect Brain`** smoothly reveals a clean 2-card comparison:
     - **Card 1 — Cloud Master (`Ran Once`):** Summary of the JS logic & UI built in the cloud.
     - **Card 2 — Local Nano Apprentice (`Runs Forever Free`):** The exact bite-sized instruction & locked JSON schema taught to Nano + a 1-line **"Refine / Teach New Skill"** input!

---

## 6. Centralized `.env` Configuration Contract

All branding and operational constants live in `.env` (with safe defaults in `.env.example` so changing the product name later takes 5 seconds):

```ini
# Branding & Identity (Change once here -> updates entire Frontend & Backend)
VITE_APP_NAME="GadgetOS"
VITE_APP_TAGLINE="Cloud Gemini builds the app once. Local Gemini Nano runs it forever for $0."
VITE_APP_DOMAIN="gadget-os.web.app"
VITE_DEFAULT_LOCALE="en"

# Backend API Connection
VITE_API_BASE_URL="http://localhost:8787/api/v1"
PORT=8787
APP_NAME="GadgetOS"

# Firebase AI Logic (v12.5+) & App Check
VITE_FIREBASE_API_KEY=""
VITE_FIREBASE_AUTH_DOMAIN=""
VITE_FIREBASE_PROJECT_ID=""
VITE_FIREBASE_STORAGE_BUCKET=""
VITE_FIREBASE_MESSAGING_SENDER_ID=""
VITE_FIREBASE_APP_ID=""
VITE_RECAPTCHA_SITE_KEY=""
VITE_APPCHECK_DEBUG="false"

# Hybrid Model Routing Constants (Nov 2026 Active Models Only)
VITE_ARCHITECT_MODEL="gemini-3.8-flash"
VITE_FALLBACK_MODEL="gemini-3.5-flash-lite"
VITE_MAX_NANO_SCHEMA_FIELDS="6"
VITE_MAX_NANO_INPUT_CHARS="6000"
VITE_DAILY_COMPILE_QUOTA_GUEST="20"
```

---

## 7. The 4 Pre-Installed Real Gadgets (Zero Fake Data — Instant Everyday Utility)

On first visit, the desktop features **4 sleek, genuinely useful Gadgets** that work immediately on **the user's own real inputs**:

1. **Receipt & Split Calculator (`Vision + Math`):** Drop any real receipt photo (or paste messy restaurant text) $\rightarrow$ **Local Nano (`JPEG + Locked JSON`)** extracts items & tax locally; **Client JS** computes exact per-person splits with tip sliders!
2. **Tone & Grammar Studio (`Text`):** Paste any rough English email/message $\rightarrow$ **Local Nano** diagnoses tone & returns crisp `Direct`, `Diplomatic`, and `Executive` rewrites (`$0.00`, private drafts never hit a 3rd-party server!).
3. **Private Clause & NDA Scanner (`Privacy + Escalation`):** Paste any freelance contract or NDA paragraph $\rightarrow$ **Local Nano** scans clauses locally (`SAFE` vs `WATCH` vs `HIGH_RISK`); if `HIGH_RISK` is flagged, one click escalates **only that anonymized clause** to **Cloud Master** for redline wording!
4. **Messy Notes to Action Board (`Productivity`):** Paste raw meeting/lecture notes $\rightarrow$ **Local Nano** extracts structured `{ task, owner, priority }` JSON items into an interactive Kanban/Checklist saved in the Gadget's local storage!
