# 🏥 Cholo Daktar Dekhai (`NoSerial AI`)

### *Less Waiting. Better Care. For Everyone.*

[![Live Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-0D7377?style=flat-square)](https://fatin-ahmed.github.io/cholo-daktar-dekhai/)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D18.0-0A2239?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org/)
[![Dependencies](https://img.shields.io/badge/Dependencies-Zero-1B998B?style=flat-square)](#run-locally)
[![SMS Budget](https://img.shields.io/badge/Bangla%20SMS-0.35%20BDT%20(%E2%89%A465%20chars)-0D7377?style=flat-square)](#2-stage-bangla-sms--035-bdt-budget)

Imagine walking into a busy outpatient department (OPD) in Bangladesh: you stand in one line just for a paper slip, commute blindly across Dhaka traffic not knowing when your turn will actually arrive, or lose hours in a crowded waiting room because a doctor was delayed by an emergency OT.

**Cholo Daktar Dekhai (`NoSerial AI`)** is a bilingual OPD queue management system, traffic-aware commute scheduler, and Bangla patient assistant built for **every patient**—from smartphone QR users commuting across the city to walk-in button-phone patients using 10-second counter check-in or missed-call SMS.

> **🌐 Live Demo:** **[fatin-ahmed.github.io/cholo-daktar-dekhai](https://fatin-ahmed.github.io/cholo-daktar-dekhai/)**  
> *Note: GitHub Pages runs the built-in client-side fallback engine (`localFallbackApi` in `index.html`) backed by `localStorage`. For atomic JSON persistence (`data/queue-db.json`), multi-tab sync, automatic `<= 65`-char Bangla SMS audit logging, strict static allowlist security, and the live `/api/chat` backend, run `node server.js` locally.*

---

## 📸 Screenshots

| Patient Website (Travel Buffer & Smart Routing) | Active Ticket Pass & 2-Stage Bangla SMS |
| :---: | :---: |
| ![Patient Website Portal](docs/screenshots/patient-portal.png) | ![Active Ticket Pass and 2-Stage SMS](docs/screenshots/patient-ticket.png) |

| Doctor Screen (`Chamber Live`, `Delay Broadcast`, `Smart Snooze`) | Admin Dashboard & Live Bangla SMS Audit Log |
| :---: | :---: |
| ![Doctor Screen Console](docs/screenshots/doctor-screen.png) | ![Admin Dashboard and SMS Audit Log](docs/screenshots/admin-dashboard.png) |

---

## 💡 Real-World Problems Solved

| Hospital Pain Point | How Cholo Daktar Dekhai Solves It |
| :--- | :--- |
| **Commuting across Dhaka traffic with static alerts** | **3-Tier Travel-Buffer Selector** (`Nearby: 15 min / 3 turns`, `Medium: 45 min / 8 turns`, `Far: 90 min / 15 turns`) triggers **2-Stage Bangla SMS** alerts—an early Departure Alert at the patient's travel threshold plus a Final Ready Alert `3` turns before their turn—paired with **Hourly Batch Time-Slots** (`10` serials/hour starting `6:00 PM`, e.g., `Serial 1–10: 6:00–7:00 PM`). |
| **Doctor delays wasting early serials (`+2–3 hr` OT / traffic)** | **Chamber Status Control** (`Not Started`, `Chamber Live`, `Delayed`) pauses the live countdown until the doctor clicks **Chamber Live**. Doctors can send a **45m Pre-Chamber Check-In Ping** or click a **1-Click Delay Broadcast** (`+30m`, `+1 hr`, `+2 hr`, `+3 hr`) to shift ETAs and batch windows across every portal—automatically unlocking **Shift to Next-Day Priority #1 (No Extra Fee)** when a delay reaches `>= 2 hours`. |
| **Button-phone exclusion & queue anxiety** | **10-Second Ticket Counter** and **Missed Call → Live Bangla SMS** lookup give non-smartphone patients live serial status on any feature phone. Stuck patients can trigger a **Traffic Snooze (`+3` to `+5` spots)** instead of losing their serial. |
| **Priority line starving regular patients** | **Bounded `3 Regular : 1 Priority` Fairness** prevents regular queues from freezing while still prioritizing Elderly 60+, Pregnant, Disabled, and `Next-Day Priority #1` patients cleanly. |

---

## ✨ Portals & Core Features

1. **🧑‍🤝‍🧑 Patient Website (`index.html`)**
   - **Single-Portal Check-In & Pass:** Book a free serial token or look up an active token by 11-digit mobile number (`01XXXXXXXXX`) in one unified workflow.
   - **Commute Travel-Buffer & Batch Slots:** Choose `Nearby` (`15m / 3 turns`), `Medium` (`45m / 8 turns`), or `Far` (`90m / 15 turns`) and view assigned hourly `Batch` windows (`6:00–7:00 PM`, `7:00–8:00 PM`, etc.).
   - **2-Stage Bangla SMS Preview & Auto-Clear Banner:** Shows live `Stage 1 (Departure)` and `Stage 2 (Final Ready)` alerts, **Missed Call SMS** lookup, and **Traffic Snooze (`+3` to `+5` spots)**. Temporary custom SMS banners (`custom_sms_banner`) automatically clear once queue progress advances (`ahead_count` changes or turn reaches `YOUR TURN NOW!`).
   - **Delay Sync & Next-Day Priority #1:** Displays chamber status notices, 45-min pre-chamber check-in pings, Bangla delay broadcasts, and automatically reveals **Shift to Next-Day Priority #1 (No Extra Fee)** whenever chamber delay reaches `>= 120` minutes.
   - **Wall QR Modal:** Generates a scannable/printable department QR check-in modal directly from the header.

2. **🎫 Ticket Counter Portal**
   - Staff-authenticated (`CNT-102`) 10-second walk-in registration with Travel-Buffer and Priority support.
   - Generates an inline printable serial slip with department room & shifted batch window.
   - Includes a dedicated **Missed Call → Live Bangla SMS Simulator** and searchable department waiting list.

3. **🩺 Doctor Screen**
   - Staff-authenticated (`DOC-2041`) chamber console with **Chamber Status** (`Not Started`, `Chamber Live`, `Delayed`), **45m Pre-Chamber Ping**, and **1-Click Doctor Delay Broadcast** (`+30m`, `+1 hr`, `+2 hr`, `+3 hr`, `Reset / On Time` with quick chips for `Emergency OT`, `Dhaka Traffic`, `Ward Round`).
   - Consult timer stays **PAUSED** until clicking **Chamber Live**.
   - **Complete & Call Next** advances visits and automatically logs Stage 1 / Stage 2 Bangla SMS alerts as waiting patients hit their turn thresholds.
   - **Smart Snooze (+3)** moves a delayed regular patient back ~3 regular slots rather than dropping them to the end of the queue, plus **Announce in Bangla (TTS)** using browser `SpeechSynthesis` (`bn-BD`).

4. **📊 Admin & Impact Dashboard**
   - Live KPI cards: **Total Tokens Today**, **QR / Web Check-In Share**, **SMS Cost Logged (BDT)** (`@ 0.35 BDT / Bangla SMS segment`), and **Clinic Gross Margin** (`2,000 BDT (66.7%)` — `3,000 BDT/mo fee − 1,000 BDT SMS & cloud`).
   - Department load breakdown and a searchable **Live Bangla SMS Audit Log** showing `logged_local`, `auto_stage1_sms`, `auto_stage2_sms`, `traffic_snooze_sms`, `missed_call_sms`, `delay_broadcast_sms`, `next_day_priority_sms`, and `checkin_ping_sms` rows.

5. **💬 Smart Bangla Patient Assistant (`/api/chat`)**
   - Floating bottom-right chat helper supporting **Bangla, Banglish, and English**.
   - Routes symptoms to the right OPD room, checks live queue status from an 11-digit mobile number or token code (e.g., `M-001`), detects emergency red flags (directing immediately to Emergency / `999`), and supports optional `GEMINI_API_KEY` LLM replies.

---

## ⚙️ Queue Fairness & 2-Stage SMS Engine

### Bounded Queue Ordering (`buildOrderedWaiting`)
Waiting tokens per department are always ordered by:
1. **`Next-Day Priority #1`** (`next_day_priority: true`) — Rescheduled patients from `>= 2 hr` delayed chambers sit at the very front ahead of the regular cycle.
2. **3 Regular : 1 Priority Cycle** — Serves up to 3 Regular tokens (`consec_reg_served < 3`) before interleaving 1 Priority token, then resets the streak so neither regular nor priority lines stall.
3. **Targeted `Smart Snooze (+3)`** — Re-inserts the currently called regular token strictly at index `2` among remaining regular waiting tokens (`~3` regular spots back) rather than pushing them behind all priority/queued tokens.

### 2-Stage Bangla SMS & `0.35 BDT` Budget
- **`fitSms65()` + `computeSmsCostBdt()`:** Every Bangla SMS written to `smsLogs` (check-in, `auto_stage1_sms`, `auto_stage2_sms`, missed call, traffic snooze, delay broadcast, check-in ping, and next-day shift) is kept strictly **`<= 65` Unicode characters**, fitting within 1 UCS-2 SMS segment (`0.35 BDT`).
- **Auto-Triggered Thresholds on `Complete & Call Next`:**
  - `Medium` (`8` turns) or `Far` (`15` turns) commuters reaching `ahead_count === buf.turns` automatically log **`auto_stage1_sms`** (Departure Alert).
  - Any waiting patient reaching `ahead_count === 3` automatically logs **`auto_stage2_sms`** (Final Ready Alert).

---

## 🧭 Smart Room Routing & Dynamic Wait Estimate

Rule-based triage in `index.html` automatically routes symptom keywords before booking:

| Department | Prefix | Room | Matched Symptom Keywords | Default Urgency |
| :--- | :--- | :--- | :--- | :--- |
| **Medicine** | `M-xxx` | `Room 204` | Fever (`jor`), cough (`kashi`), general symptoms (default) | `REGULAR` |
| **Cardiology** | `C-xxx` | `Room 302` | Chest pain (`buk`/`chest`), heart, BP (`pressure`), breathing (`shash`/`breath`) | `EMERGENCY` |
| **Pediatrics** | `P-xxx` | `Room 108` | Child/baby symptoms (`shishu`, `baby`, `child`, `baccha`, `kid`) | `PRIORITY` |
| **Orthopedics** | `O-xxx` | `Room 215` | Bone, joint, knee, fracture, hand/leg, back pain (`hath`, `pa`, `komor`) | `REGULAR` |

> **Dynamic ETA & Batch Windows:** Estimated wait multiplies patients ahead by rolling average consult minutes (`3–30 min`, default `8 min`) plus any active `delay_minutes`. Hourly batch slots (`10` serials/batch starting `6:00 PM` Dhaka time) automatically shift across all portals during doctor delays.

---

## 📁 Project Structure

```text
cholo-daktar-dekhai/
├── index.html              # Unified 4-portal SPA, localFallbackApi & Bangla Chat UI
├── server.js               # Zero-dependency Node.js HTTP server, queue engine & /api/chat
├── package.json            # Package metadata & start/dev scripts (Node >= 18)
├── .gitignore              # Excludes data/, node_modules/, .env, and logs
├── docs/
│   └── screenshots/        # Up-to-date Patient, Ticket Pass, Doctor & Admin UI captures
└── data/                   # Runtime JSON store (data/queue-db.json, git-ignored)
```

---

## 🚀 Run Locally

### Prerequisites
- **[Node.js](https://nodejs.org/) `>= 18.0.0`** (uses built-in `node:http`, `node:fs`, `node:path`, `node:url` — **zero `npm install` needed**).

### Steps
1. **Clone the repository and enter the folder:**
   ```bash
   git clone https://github.com/fatin-ahmed/cholo-daktar-dekhai.git
   cd cholo-daktar-dekhai
   ```
2. **Start the local live server:**
   ```bash
   node server.js
   ```
   *(Or run `npm start`, or `npm run dev` for `--watch` reload during development.)*
3. **Open in your browser:**  
   Visit **`http://127.0.0.1:8080/`**  
   - The status badge shows **`Local Node.js Live`**, queues and SMS audit logs persist in `data/queue-db.json`, and the bottom-right chatbot talks live to `/api/chat`.
   - Opening `index.html` directly runs in standalone client-side fallback mode (`localFallbackApi`).

### Demo Staff Credentials
| Portal | Staff ID | Password |
| :--- | :--- | :--- |
| **Ticket Counter** | `CNT-102` | `demo1234` |
| **Doctor Screen** | `DOC-2041` | `demo1234` |

---

## 🔒 Security, Backend API & Environment Variables

### Static File Allowlist (`serveStaticFile`)
`server.js` restricts HTTP static GET/HEAD access to a strict allowlist:
- **Allowed (`200 OK`):** `/`, `/index.html`, and assets under `docs/`.
- **Blocked (`403 Forbidden`):** Dotfiles (`.env`, `.gitignore`) and non-allowlisted files/paths (`/server.js`, `/package.json`, `/data/queue-db.json`, `/README.md`).

### HTTP Endpoints (`server.js`)
| Method & Path | Purpose | Actions / Parameters |
| :--- | :--- | :--- |
| `GET /api/health` | Server health, Dhaka date & LLM status | — |
| `POST /api/cholo-daktar` | Queue, SMS & chamber state actions | `issue_token`, `login`, `queue`, `doctor_chamber_status`, `doctor_checkin_ping`, `doctor_delay_broadcast`, `doctor_next`, `doctor_snooze`, `patient_snooze`, `missed_call_status`, `shift_next_day`, `dashboard` |
| `POST /api/chat` | Bangla / Banglish / English patient assistant | `chatInput` (or `message`), `sessionId`, `action: "loadPreviousSession"` |

### Optional Environment Variables
| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `8080` | HTTP server port |
| `HOST` | `127.0.0.1` | Bind host address |
| `GEMINI_API_KEY` | *(unset)* | Optional Gemini API key for LLM replies alongside rule-based triage & token lookup |
| `COUNTER_DEMO_PASS` | `demo1234` | Override Ticket Counter staff password |
| `DOCTOR_DEMO_PASS` | `demo1234` | Override Doctor Screen staff password |

---

## 🛠️ Tech Stack
- **Frontend:** HTML5, Tailwind CSS (CDN), Vanilla JavaScript, Browser `SpeechSynthesis` (`bn-BD` / Bangla TTS)
- **Backend:** Zero-dependency Node.js ES Modules (`server.js`) + JSON file persistence (`data/queue-db.json`)
- **Offline / Static Fallback:** Built-in `localFallbackApi` (`localStorage`) synced 1:1 with backend rules for standalone usage (e.g., GitHub Pages)

---

## 👨‍💻 Author
**MD. Fatin Ahamed**  
Computer Science & Engineering, BRAC University  
📩 `md.fatin.ahamed@g.bracu.ac.bd`
