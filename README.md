# GadgetOS

**Cloud Gemini builds the app once. Local Gemini Nano runs it on your device for $0.00.**

Built for the **Google Firebase `#BuildHybridAI 2026` Hackathon** · Open Source under the [MIT License](./LICENSE)

---

## Why We Built This

When you build a small everyday software tool with AI (like a receipt parser, a live screen reader, or a contract clause checker), you usually run into two practical engineering trade-offs:

1. **Calling a large cloud model on every click is wasteful for routine tasks:** If an app processes 25 rows of a table or checks a camera feed every two seconds, sending every single step to a cloud API adds latency, burns quota, stops working offline, and sends private user files over the network.
2. **A 3B local browser model cannot do everything in one giant prompt:** Chrome's built-in **Gemini Nano** runs right on the user's machine for `$0.00` and keeps data local, but if you ask a 3B model to parse a long document, do arithmetic, and format a complex report all at once, it struggles.

**GadgetOS** connects those two strengths using **Firebase AI Logic (`firebase/ai`)**:

- **Compile once in the cloud (`InferenceMode.ONLY_IN_CLOUD`):** A large cloud Gemini model acts as the software architect. It writes the UI, puts all deterministic work (math, filtering, deduplication, state, charts, Web Workers) into plain JavaScript, and breaks the AI work down into small, JSON-schema-locked tasks sized specifically for a 3B local model.
- **Run locally as many times as you want (`InferenceMode.PREFER_ON_DEVICE`):** Once an app is built, daily interactions run on Chrome's built-in **Gemini Nano** (`text` and `image` inputs) at `$0.00` marginal token cost, even with Wi-Fi turned off.

---

## How GadgetOS Uses Gemini Nano in Practice

Instead of treating local AI as a single "summarize text" button, GadgetOS gives generated apps an execution runtime designed around how small on-device models actually perform best:

### 1. Multi-Step Specialist Chains (`session.clone()` LRU Pool)
Because local inference is free, a single app can split a complex job across multiple narrow Nano specialists:
- **Example:** In a live stream or camera workflow, *Specialist 1* (`image + text`) observes the frame and extracts raw text or scene events. Plain JavaScript deduplicates what was already seen. *Specialist 2* (`text`-only) scores sentiment, urgency, or safety rules only on newly detected items.
- **Warm KV Cache without Context Bleed:** Under the hood (`frontend/src/ai/nanoSessionPool.ts`), GadgetOS keeps up to 4 active `(modality + systemPrompt)` template sessions warm in memory (`90s` idle TTL). Each inference runs on an isolated `await baseSession.clone()` and destroys the clone immediately after completion. Repeat calls reuse the prefill cache while keeping every frame or chunk clean.

### 2. Chunked Batch Processing (JS Map-Reduce + Local Nano)
Rather than stuffing 20 paragraphs or table rows into one prompt, apps split large inputs in JavaScript, iterate sequentially through `window.os.ai.nano(...)` with live step progress, and compute final totals or SVG charts deterministically in JS. Running 25 local Nano calls in a loop costs `$0.00`.

### 3. Background Workers for Continuous Streams (`window.os.worker`)
Apps that watch a screen region (`getDisplayMedia`), webcam (`getUserMedia`), or large local file can spawn a sandboxed Web Worker (`OffscreenCanvas` + WebAssembly + Transferable `ArrayBuffer`s). Frame cropping and pixel-change checks happen off the main thread so unchanged frames never trigger unnecessary Nano calls and the UI stays responsive.

### 4. Honest Hybrid Escalation & Cross-Device Fallback
- **Intentional Cloud Escalation (`window.os.ai.master`):** When a workflow genuinely needs broad reasoning (such as drafting a formal multi-page revision after local Nano flags risky clauses), the app hands just that step to Cloud Gemini.
- **Mobile & Browser Fallback (`inCloudParams`):** Every published app can be installed as a standalone PWA (`/app/:slug`). On desktop Chrome with Built-in AI available, it runs locally on the GPU. On phones or browsers without `window.LanguageModel`, `firebase/ai` automatically routes through `gemini-3.5-flash-lite` so shared links still work anywhere.

---

## Architecture Overview

```mermaid
flowchart TB
  subgraph BuildTime["1. Build Time (Cloud Architect — ONLY_IN_CLOUD)"]
    UserPrompt["User Prompt or Runtime Auto-Heal"] --> JobQueue["Async Compile Job (/api/v1/ai/jobs)"]
    JobQueue --> Architect["Cloud Gemini Architect (Structured GadgetSpec)"]
    Architect --> Spec["Compiled App (UI + JS/Worker Logic + Narrow Nano Schemas)"]
  end

  subgraph RunTime["2. Daily Runtime (Hybrid Execution — PREFER_ON_DEVICE)"]
    Spec --> Sandbox["Cross-Origin Sandbox (/sandbox/gadgets/:id · CSP: connect-src 'none')"]
    Sandbox -->|"window.os.worker"| Worker["Web Worker (OffscreenCanvas / Wasm / Stream Gating)"]
    Sandbox -->|"window.os.ai.nano() / prompt()"| HybridEngine["Firebase AI Logic (PREFER_ON_DEVICE + App Check)"]
    HybridEngine -->|"Desktop Chrome GPU ($0.00, Offline)"| SessionPool["Gemini Nano 3B + LRU session.clone() Pool"]
    HybridEngine -->|"Mobile / Unsupported Browser"| LiteFallback["Cloud Fallback (gemini-3.5-flash-lite)"]
    Sandbox -->|"window.os.ai.master()"| CloudMaster["Optional Heavy Cloud Step"]
  end

  subgraph Distribution["3. Multi-Window Mesh & Open Web PWA"]
    Sandbox <-->|"BroadcastChannel"| Mesh["Inter-App Inbox / Outbox Across Windows & Tabs"]
    Spec --> Store["Public Store (/store) & Installable Standalone PWAs (/app/:slug)"]
  end
```

### Core `firebase/ai` Integration

Hybrid routing lives in `frontend/src/ai/hybridEngine.ts`, `frontend/src/ai/nanoCascadeRunner.ts`, and `frontend/src/ai/nanoSessionPool.ts`:

```ts
const model = getGenerativeModel(ai, {
  mode: InferenceMode.PREFER_ON_DEVICE,
  onDeviceParams: {
    createOptions: {
      expectedInputs: hasImage ? [{ type: 'text' }, { type: 'image' }] : [{ type: 'text' }],
      expectedOutputs: [{ type: 'text' }],
      initialPrompts: [{ role: 'system', content: [{ type: 'text', value: systemPrompt }] }],
    },
    promptOptions: { responseConstraint: jsonSchema },
  },
  inCloudParams: {
    model: cfg.fallbackModel, // "gemini-3.5-flash-lite"
    systemInstruction: systemPrompt,
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: firebaseSchema,
      thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
    },
  },
});
```

---

## Key Platform Features

- **Cross-Origin Zero-Egress Sandbox:** Generated apps run on a dedicated sandbox origin (`/sandbox/gadgets/:id` with `CSP: connect-src 'none'`). Apps get clean access to standard browser APIs (Canvas, Workers, WebAssembly, MediaDevices, Audio, SpeechSynthesis, IndexedDB) without access to host session tokens or external network requests.
- **Live Local `$0.00` Telemetry (`window.os.ai.stats`):** Apps and the OS shell display live on-device call counts, latency, and provenance (`Local Nano · $0.00` vs `Cloud Fallback`), plus an automatic **Offline Mode** indicator when Wi-Fi is disconnected.
- **`Inspect Brain` (`v1 <-> v2` History) & `Auto-Heal`:** Inspect the exact schemas and code generated by the Cloud Architect, switch between versions without losing local storage state, or repair runtime script errors with one click.
- **Inter-App Bus & `Ctrl+K` Global Orchestrator:** Apps can pass typed payloads across open windows or multi-monitor popout tabs (`/?window=:slug`) via `window.os.outbox` / `window.os.inbox`, and expose actions to the BM25-indexed `Ctrl+K` command bar.
- **Public Store (`/store`) & Installable PWAs (`/app/:slug`):** Browse, test, fork, or install individual tools as standalone Desktop, Android, or iOS PWAs with dynamically generated `manifest.webmanifest` files and PNG icons.

---

## Where GadgetOS Goes Next

Right now, browser-native local inference is at its strongest on desktop Chrome, while mobile devices still lean on our `firebase/ai` cloud fallback. What excites us about building on standard web APIs and Firebase AI Logic is where the hardware curve is heading over the next year or two:

1. **Zero-Rewrite Migration to Mobile On-Device AI:** As built-in browser models expand to Android and NPU-equipped laptops, every app already created on GadgetOS automatically shifts from cloud fallback to local execution without changing app code.
2. **Real-Time Multimodal Field & Accessibility Tools:** Combining `OffscreenCanvas` camera gating, multimodal Gemini Nano scene understanding, and native Web Speech APIs opens the door to practical offline assistants—such as hands-free workshop checklists, lab timers, and live visual descriptions.
3. **Composable Personal Software:** Instead of monolithic apps, users can snap small, single-purpose tools together across tabs—where a screen-capture extractor feeds a local translator, which feeds a personal study deck—all running locally on the user's own hardware.

---

## Quickstart

### Prerequisites
- **Node.js `22.5+` or `24+`** (uses Node's built-in `node:sqlite` — no native C++ build tools required)
- **Google Chrome `138+`** (recommended for on-device **Gemini Nano**)

### Enable Chrome Built-in Gemini Nano (For Local `$0.00` Execution)
1. `chrome://flags/#optimization-guide-on-device-model` -> **Enabled BypassPerfRequirement**
2. `chrome://flags/#prompt-api-for-gemini-nano` -> **Enabled**
3. `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` -> **Enabled** (for image, camera, and screen crops), then relaunch Chrome.

*(If these flags are off or you open GadgetOS on mobile, `firebase/ai` will use the configured cloud fallback model.)*

### Run Locally
```bash
cp .env.example .env
# Fill in your Firebase AI Logic / Gemini keys in .env
npm install
npm run dev
```

- **Desktop Studio:** `http://localhost:5173`
- **Public App Store:** `http://localhost:5173/store`
- **Backend API:** `http://localhost:8787`

### Build & Run Tests
```bash
npm test
npm run build
```

Deployment configurations are included for **Firebase Hosting + Cloud Run** (`firebase.json`) and **Docker Compose** (`docker compose up --build -d`).

---

## License

This project is open-source software licensed under the **[MIT License](./LICENSE)**.
