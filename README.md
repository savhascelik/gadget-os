# GadgetOS

Turn repeatable daily tasks into small, updatable apps powered by local Gemini Nano.

Live Workspace: https://gadget-os.web.app  
Public App Store: https://gadget-os.web.app/store  
Open source under the [MIT License](./LICENSE), built for the Google Firebase #BuildHybridAI Hackathon.

## Why This Exists

Most of the work we do on a computer is made up of small, repetitive chores. Maybe you export a CSV every week and filter it the same way, pull totals out of screenshots and invoices, watch a fast-moving YouTube live chat to catch actual viewer questions, track the calories in your lunch, or turn rough meeting notes into a to-do board.

Pasting the same instructions into a chat window every morning gets old quickly because chat replies disappear as soon as you move on. At the same time, building a traditional web app that sends every click, table row, or camera frame to a large cloud model feels wasteful. Latency adds up, API credits burn on routine work, your private files travel over the network, and the tool stops working the moment your connection drops.

GadgetOS takes a simpler, more practical path. You describe the tool you want once in plain English. Cloud Gemini acts as the software architect, writing clean HTML, CSS, and JavaScript for all the mechanical parts like tables, math, charts, canvas cropping, and local storage, while wiring Chrome's built-in Gemini Nano into the specific functions that actually need language or visual understanding. Once compiled, the app runs those everyday AI steps directly on your own machine for $0.00.

## Everyday Apps Running in the Store

If you visit https://gadget-os.web.app/store right now, you can open, install, or inspect a dozen working hybrid apps built on this model.

Excel Slide and SQL Workbench lets you drop in a local CSV or JSON dataset, ask a question in plain English, and have local Gemini Nano write the SQL query while client JavaScript renders KPI cards, distribution bars, and category shares. Because personal tools are meant to grow with you, opening the app in Studio lets you ask for new visual widgets and upgrade it to a new version without losing your saved queries.

Stream Chat Catcher solves a very different kind of daily problem. You draw a vertical selection box over the chat column of a live stream, and local Gemini Nano reads the visible lines through multimodal OCR and separates genuine viewer questions from general chatter at zero token cost.

Apps can also work together side by side. When you snip a metric from a report image inside Canvas Region Crop OCR, a small local Gemini Nano message adapter translates that output into the format expected by Notes to Action Board next door and drops a ready-to-track card straight onto your Kanban list. Alongside productivity tools, the Store includes everyday utilities like Calorie Vision Studio for meal photo macro estimation and Tactical Tic Tac Toe, where local JavaScript validates every move returned by Gemini Nano so the board state always stays legal.

## How It Is Built

GadgetOS was developed in Google Antigravity using Firebase AI Logic (`firebase/ai`), Firebase App Check, Firebase Hosting, React, TypeScript, and a lightweight Node.js backend backed by `node:sqlite`.

Under the hood, we split cloud compilation from local runtime execution. When you create or update an app, a two-stage Cloud Gemini compiler first plans the blueprint of local Nano tasks, JSON schemas, and tools, then generates raw unescaped HTML and JavaScript checked by an AST and schema linter before saving. That two-stage split keeps version upgrades clean and avoids truncated scripts.

At runtime, every app runs inside an isolated sandbox (`CSP: connect-src 'none'`) and talks to our hybrid engine through simple `window.os.ai` helpers. Small on-device models do their best work when each step is narrow and structured, so we provide schema-checked retries, sliding-window agent memory that stays comfortably within local context limits, sequential chunk helpers for longer lists, and a warm session pool that clones system prompts cleanly per call. On desktop Chrome 138+ with Built-in AI enabled, text and image prompts execute locally on the user's GPU for $0.00, and local-file apps keep working even with Wi-Fi turned off. When someone opens a shared link or installs a PWA on a phone or a browser where local Gemini Nano is not available yet, signed-in workspaces fall back smoothly through Firebase AI Logic in the cloud so the app stays usable everywhere without exposing unauthenticated cloud endpoints.

## Where Desktop and Mobile Go Next with PWAs and Nano

Every app on GadgetOS already ships with its own Web App Manifest and service worker, meaning you can install the workspace or any individual Store app onto your desktop Dock or your phone home screen as a standalone fullscreen PWA with a single click.

Today, desktop Chrome gives us an honest preview of how good local-first web software feels when a browser app can tap directly into an on-device model with no multi-gigabyte installer and no API key setup. Right now mobile browsers still rely on our cloud safety net for the AI step, and we are upfront about that. What makes us genuinely optimistic about building on standard PWAs and Firebase AI Logic is watching where mobile hardware and browsers are heading next.

As built-in Nano models and NPU access roll out to mobile browsers over the coming year, these exact same lightweight PWAs on an Android or iOS home screen will be able to shift from cloud fallback to running locally in your pocket without changing a line of application code. A meal tracker, a receipt splitter, a whiteboard snipper, or a field checklist on your phone becomes an instant, offline, private tool where your camera photos never leave your device. Instead of renting twenty rigid SaaS subscriptions for small daily routines, people can keep a handful of personal, updatable apps that live on their own screens and run on their own chips.

## Running Locally

You will need Node.js `22.5+` or `24+` (which includes native `node:sqlite`) and Google Chrome `138+` if you want on-device Gemini Nano execution.

To turn on Chrome's built-in Gemini Nano for $0.00 local text and vision runs, open the following three flags in Chrome, set the first one to Enabled BypassPerfRequirement and the other two to Enabled, then relaunch the browser:

```text
chrome://flags/#optimization-guide-on-device-model
chrome://flags/#prompt-api-for-gemini-nano
chrome://flags/#prompt-api-for-gemini-nano-multimodal-input
```

Then clone the repository, configure your environment file, install dependencies, and start the dev servers:

```bash
cp .env.example .env
npm install
npm run dev
```

The workspace opens at `http://localhost:5173`, the Store runs at `http://localhost:5173/store`, and the API server listens on `http://localhost:8787`. You can run the full test suite and production build anytime with:

```bash
npm test
npm run build
```

## License

Released under the [MIT License](./LICENSE).
