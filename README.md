# GadgetOS — Cloud Gemini Builds the App Once. Local Gemini Nano Runs It Forever for $0.00.

> **Google Firebase `#BuildHybridAI 2026` Submission (`gadget-os.web.app`)**  
> **Core Thesis:** Cloud Gemini (`InferenceMode.ONLY_IN_CLOUD`) architects a sandboxed mini-application **once** and calibrates a narrow, grammar-locked JSON task for Chrome's built-in 3B `Gemini Nano` (`InferenceMode.PREFER_ON_DEVICE`) — so every Gadget you create, publish, fork, or install as an offline PWA runs forever on the user's device for **`$0.00` marginal token cost** and **zero data exfiltration**.

---

## Why Open-Web Hybrid PWAs Beat Cloud-Locked Desktop Wrappers

Recent "installable AI artifact" wrappers still trap everyday tools inside a cloud-tethered subscription loop: users must stay online, install a proprietary desktop host, sign into a paid AI account just to open a shared tool, send sensitive documents to remote servers, and burn their personal message quota on every single click.

**GadgetOS** uses the official **`firebase/ai`** Web SDK (`firebase ^13.4` + Firebase App Check) + **Chrome Built-in `Gemini Nano`** to decouple **one-time cloud software synthesis** from **infinite local execution**:

| Dimension | Cloud-Locked Desktop Wrappers | GadgetOS (`firebase/ai` + Chrome `Gemini Nano`) |
| :--- | :--- | :--- |
| **Runtime Cost & Quota** | Every button click inside the app burns the user's cloud plan quota | **`$0.00` / `0.00` credits** — runs locally on the device's GPU forever |
| **Offline / Airplane Mode** | Cannot even open the app without internet & active cloud login | **100% Offline-Capable** — opens via Service Worker and runs `Gemini Nano` with Wi-Fi off |
| **Sharing with Clients & Teams** | Recipient must install a proprietary desktop app and hold an AI account | **Zero-Login Open Web & PWA** — anyone opens `/store/:slug` or installs `/app/:slug` immediately |
| **Confidential Data (Finance / Legal / Health)** | Every prompt, receipt, and contract is transmitted to external cloud servers | **Zero Data Egress (`CSP: connect-src 'none'`)** — sensitive inputs never leave the local browser |
| **Platform Reach** | Locked to macOS & Windows desktop wrappers only | **Universal** — Desktop GPU (`ON_DEVICE`) + seamless `gemini-3.5-flash-lite` safety net on **Android & iOS PWAs** |
| **App Ecosystem & Composability** | Isolated single-window artifacts | **Public App Store (`/store`) + `<1ms` Cross-App `BroadcastChannel` Mesh (`window.os.bus`)** |

### How the Dual-Tier Engine Splits Work

1. **Compile Time (`InferenceMode.ONLY_IN_CLOUD` — `gemini-3.8-flash`):**
   - Synthesizes clean HTML/CSS/JS inside an isolated sandbox (`0` runtime AI tokens for math, sorting, canvas cropping, filters, and persistence).
   - Designs 1–3 atomic **`NanoTasks`** (`<= 6` flat fields) locked with `Schema.object` + `responseConstraint` specifically calibrated for a 3B on-device SLM.
   - Explicitly reserves **`MasterTasks`** (`ONLY_IN_CLOUD`) only for deep multi-clause reasoning (such as drafting formal legal contract amendments) or `_delegateToMaster: true` escalations.
2. **Infinite Runtime (`InferenceMode.PREFER_ON_DEVICE` — Chrome Built-in `Gemini Nano` 3B):**
   - Runs locally on desktop GPU at **`$0.00` token cost**, **100% offline**, supporting both text and multimodal `image/jpeg` / `image/png` `inlineData`.
   - Seamlessly falls back via `inCloudParams` (`gemini-3.5-flash-lite`) on mobile Android/iOS PWAs or browsers where `window.LanguageModel` is not yet exposed, surfacing live provenance (`Local Nano · $0.00` vs `Hybrid Safety Net`) from `response.inferenceSource`.

---

## Hybrid System Architecture

```mermaid
flowchart TB
  subgraph CompileTier["1. Compile Time (ONLY_IN_CLOUD — gemini-3.8-flash)"]
    Prompt["Natural Language Prompt or Runtime Auto-Heal"] --> Architect["Cloud Master Architect (Schema.object)"]
    Architect --> Spec["Compiled GadgetSpec (HTML/JS + 3B Nano JSON Grammar + Master Escalations)"]
  end

  subgraph RuntimeTier["2. Infinite Runtime (PREFER_ON_DEVICE — $0.00 Marginal Cost)"]
    Spec --> Sandbox["Sandboxed Gadget <iframe sandbox='allow-scripts'> (CSP: connect-src 'none')"]
    Sandbox -->|"window.os.ai.nano(taskId, input)"| HybridSDK["firebase/ai getGenerativeModel (PREFER_ON_DEVICE)"]
    HybridSDK -->|"Primary: Desktop Chrome GPU ($0.00, Offline)"| LocalNano["Chrome Built-in Gemini Nano 3B (responseConstraint)"]
    HybridSDK -->|"Mobile / Unsupported Browser Fallback"| CloudLite["Cloud Safety Net (gemini-3.5-flash-lite)"]
    Sandbox -->|"window.os.ai.master() / _delegateToMaster"| Architect
  end

  subgraph OsLayer["3. Personal OS Ecosystem & Distribution"]
    Sandbox <-->|"BroadcastChannel('os_mesh_bus') + Provenance"| Mesh["Cross-Window & Multi-Monitor Tab Mesh (<1ms)"]
    Sandbox <-->|"BM25 Progressive Discovery"| Tools["Central OS Tool Registry + Ctrl+K Global Code Mode"]
    Spec --> Store["Editorial App Store (/store) & 1-Click Offline PWAs (/app/:slug)"]
  end
```

---

## Dual-Tier `firebase/ai` Implementation Walkthrough

All client hybrid inference lives in `frontend/src/ai/hybridEngine.ts` and `frontend/src/ai/firebaseClient.ts`:

```ts
// 1. Compile Once in Cloud (ONLY_IN_CLOUD)
const masterModel = getGenerativeModel(ai, {
  mode: InferenceMode.ONLY_IN_CLOUD,
  model: env.architectModel, // "gemini-3.8-flash"
  generationConfig: {
    responseMimeType: 'application/json',
    responseSchema: GADGET_SPEC_RESPONSE_SCHEMA,
  },
});

// 2. Run Forever on Device for $0.00 (PREFER_ON_DEVICE + Locked 3B JSON Grammar)
const hybridNanoModel = getGenerativeModel(ai, {
  mode: InferenceMode.PREFER_ON_DEVICE,
  onDeviceParams: {
    promptOptions: { responseConstraint: buildNanoTaskSchema(task) },
  },
  inCloudParams: {
    model: env.fallbackModel, // "gemini-3.5-flash-lite"
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: buildNanoTaskSchema(task),
    },
  },
});
```

---

## Key OS & Judge-Ready Capabilities

- **Zero-Exfiltration `<iframe sandbox="allow-scripts">` Runtime:** Strict `Content-Security-Policy` (`default-src 'none'; connect-src 'none'`) prevents generated scripts from making outbound network calls. Every capability flows through a nonce-verified `postMessage` RPC bridge (`window.os`).
- **Live Airplane / Offline Mode Proof:** Disconnect Wi-Fi or toggle DevTools Offline mode — an emerald **`OFFLINE MODE · Local Nano Active ($0.00)`** badge lights up across the Studio, App Store, and Standalone PWAs while local `Gemini Nano` Gadgets continue running at zero network egress.
- **`Inspect Brain` (`v1 <-> v2` Time-Travel) & 1-Click `Auto-Heal with Master`:** Inspect how Cloud Master split work between Deterministic JS, 3B Local Nano, and Cloud Master; switch versions non-destructively; or repair any sandbox runtime error in one click via **`Auto-Heal with Master`**.
- **Cross-Window & Cross-Tab `BroadcastChannel` Mesh (`window.os.bus`):** Envelope-verified pub/sub (`ocr.extracted`, `quote.ready`, `action.item_created`) connects desktop windows, dual-monitor popout tabs (`/?window=:slug`), and installed standalone PWAs in `<1ms`.
- **`Ctrl+K` BM25 Global Code Mode:** Ranks registered Gadget tools via BM25 keyword search and orchestrates multi-Gadget workflows in a single command.
- **Editorial `/store` App Store & Dynamic Per-Gadget PWAs (`/app/:slug`):** Browse 8 pre-seeded flagship Hybrid AI apps (including interactive **Canvas Region Crop OCR** and **Live Change-Order & Reply Desk**), test them live inline for `$0.00`, or install any Gadget as a standalone Desktop/Android/iOS PWA with dynamic manifests, PNG icons, and `16:9` architectural previews.

---

## 1-Command Quickstart

### Prerequisites
- **Node.js `22.5+` or `24+`** (uses built-in `node:sqlite` — zero native C++ build dependencies)
- **Google Chrome `138+`** (recommended for `$0.00` on-device `Gemini Nano`)

### Enable Chrome Built-in `Gemini Nano` (Optional for Local `$0.00` Execution)
1. Open `chrome://flags/#optimization-guide-on-device-model` -> set to **Enabled BypassPerfRequirement**.
2. Open `chrome://flags/#prompt-api-for-gemini-nano` -> set to **Enabled**.
3. Open `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` -> set to **Enabled** (for JPEG/PNG receipt & canvas crop OCR), then relaunch Chrome.

### Install & Launch (`Backend :8787` + `Frontend :5173`)
```bash
cp .env.example .env
npm install && npm run dev
```

Open `http://localhost:5173` (Build Studio) or `http://localhost:5173/store` (Editorial App Store).  
Firebase Web SDK credentials can be set in `.env` or pasted live at runtime inside **Settings -> Cloud AI Connection** without restarting the server.

---

## Automated Verification & Production Deployment

```bash
# Run full backend + frontend test suite (API, RBAC/Credits, Secret Hygiene, Hybrid AI, Sandbox CSP, Offline & Auto-Heal)
npm test

# Build TypeScript backend + Vite production bundle (frontend/dist)
npm run build
```

- **Firebase Hosting + Cloud Run (`gadget-os.web.app`):** Configured via `firebase.json` and `.firebaserc` (`frontend/dist` static SPA + `/sw.js` root scope header + `/api/**` rewrite to `gadgetos-api`).
- **Self-Hosted Docker Compose:** Run `docker compose up --build -d` for single-command container deployment with persistent SQLite storage.

---

## License

Released under the [MIT License](./LICENSE).
