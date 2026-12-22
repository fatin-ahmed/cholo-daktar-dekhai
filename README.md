# 🏥 Cholo Daktar Dekhai (`NoSerial AI`)

### *Less Waiting. Better Care. For Everyone.*

[![Live Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-0D7377?style=flat-square)](https://fatin-ahmed.github.io/cholo-daktar-dekhai/)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D18.0-0A2239?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org/)
[![Dependencies](https://img.shields.io/badge/Dependencies-Zero-1B998B?style=flat-square)](#run-locally)

Imagine walking into a busy hospital in Bangladesh. You stand in a long line just to get a paper serial slip, then wait for hours unsure when your turn will come—afraid to step away even for water in case you miss your name.

**Cholo Daktar Dekhai** solves that. It is a lightweight, bilingual hospital OPD queue management system and patient assistant built for **every patient**—whether they carry a smartphone or a basic button phone.

> **🌐 Live Demo:** **[fatin-ahmed.github.io/cholo-daktar-dekhai](https://fatin-ahmed.github.io/cholo-daktar-dekhai/)**  
> *Note: GitHub Pages runs the static client-side local queue mode (`index.html`). For persistent storage (`data/queue-db.json`), multi-tab sync, Bangla SMS logging, and the `/api/chat` backend, run `node server.js` locally.*

---

## 📸 Screenshots

| Patient Website & Bangla Assistant | Doctor Screen (`Complete & Call Next`, `Smart Snooze`, `TTS`) |
| :---: | :---: |
| ![Patient Website Portal](docs/screenshots/patient-portal.png) | ![Doctor Screen Console](docs/screenshots/doctor-screen.png) |

---

## 💡 How It Helps Every Patient

- **📱 Smartphone Users (Free Web / Wall QR Check-In):**  
  Scan the hospital wall QR code, enter your symptoms in **Bangla, Banglish, or English**, and immediately receive your serial token, routed room number, queue rank, and live wait estimate—completely free.
- **📞 Button Phone Users (10-Second Ticket Counter + Bangla SMS):**  
  Share your 11-digit mobile number (`01XXXXXXXXX`) at the counter in 10 seconds. The system logs a concise **Bangla SMS** (`~0.35 BDT/segment`) with your serial number, room, and queue count.

---

## ✨ What’s Inside the App

1. **🧑‍🤝‍🧑 Patient Website**  
   - **Unified Single-Portal Flow:** Book a live serial or look up an existing booking by mobile number (`Check status by mobile`).
   - **Smart Symptom Routing & Priority Flags:** Automatically suggests the right OPD room and supports Priority check-in (`Elderly 60+`, `Pregnant`, or `Disabled`).
   - **Wall QR Modal:** Generates a printable/scannable department QR check-in view from the top header.

2. **💬 Smart Bangla Patient Assistant (`/api/chat`)**  
   - Floating bottom-right chat helper supporting **Bangla, Banglish, and English**.
   - Checks live token status from a mobile number (`017XXXXXXXX`) or token code (`M-001`), explains departments/rooms, flags emergency red-flag symptoms (directing immediately to ER / `999`), and supports optional `GEMINI_API_KEY` LLM replies.

3. **🎫 Ticket Counter Portal**  
   - Staff-authenticated 10-second walk-in registration for patients without smartphones, instant search across the waiting list, and live Bangla SMS cost/preview logging.

4. **🩺 Doctor Screen**  
   - Staff-authenticated doctor console featuring **Complete & Call Next**, **Smart Snooze (+3)** (moves a delayed patient back 3 slots instead of cancelling their turn), and **Bangla Voice Announcement** using browser SpeechSynthesis.

5. **📊 Admin & Impact Dashboard**  
   - Tracks daily check-ins, active waiting counts, QR/online counter reduction percentage, department distribution, and a full Bangla SMS audit table.

---

## 🧭 Smart Room Routing & Wait-Time Estimation

Instead of requiring patients to guess medical departments, rule-based triage routes common symptom keywords automatically:

| Department | Prefix | Room | Matched Symptom Keywords | Default Priority |
| :--- | :--- | :--- | :--- | :--- |
| **Medicine** | `M-xxx` | `Room 204` | Fever (`jor`), cough (`kashi`), general symptoms (default) | `REGULAR` |
| **Cardiology** | `C-xxx` | `Room 302` | Chest pain (`buk`/`chest`), heart, BP (`pressure`), breathing (`shash`) | `EMERGENCY` |
| **Pediatrics** | `P-xxx` | `Room 108` | Child/baby symptoms (`shishu`, `baby`, `child`, `baccha`) | `PRIORITY` |
| **Orthopedics** | `O-xxx` | `Room 215` | Bone, joint, knee, hand/leg, back pain (`hath`, `pa`, `komor`) | `REGULAR` |

> **Dynamic Wait Estimate:** Wait time multiplies the number of patients ahead (accounting for priority ordering) by the rolling average consultation duration (`3–30 min`, defaulting to `8 min`), updated as patients complete visits.

---

## 📁 Project Structure

```text
cholo-daktar-dekhai/
├── index.html              # Single-file responsive web app (Patient, Counter, Doctor, Admin & Chat UI)
├── server.js               # Zero-dependency Node.js HTTP server, queue engine & Bangla chatbot API
├── package.json            # Package metadata & npm start/dev scripts (Node >= 18)
├── .gitignore              # Excludes runtime data/, node_modules/, .env, and logs
├── docs/
│   └── screenshots/        # UI screenshots embedded in README
└── data/                   # Auto-created on first server run (stores queue-db.json)
```

---

## 🚀 Run Locally

### Prerequisites
- **[Node.js](https://nodejs.org/) `>= 18.0.0`** (uses built-in `node:http`, `node:fs`, `node:path` — **zero `npm install` needed**).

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
   *(Or use `npm start`, or `npm run dev` for watch mode during development.)*
3. **Open in your browser:**  
   Visit **`http://127.0.0.1:8080/`**  
   - The status strip shows **`Local Node.js Live`**, tokens and Bangla SMS logs persist in `data/queue-db.json`, and the bottom-right chatbot talks live to `/api/chat`.
   - You can also open **`index.html`** directly for standalone local browser mode.

### Demo Staff Credentials
| Portal | Staff ID | Password |
| :--- | :--- | :--- |
| **Ticket Counter** | `CNT-102` | `demo1234` |
| **Doctor Screen** | `DOC-2041` | `demo1234` |

---

## ⚙️ Backend API & Environment Variables

### Endpoints (`server.js`)
| Method & Path | Purpose | Actions / Parameters |
| :--- | :--- | :--- |
| `GET /api/health` | Server health, Dhaka service date & LLM status | — |
| `POST /api/cholo-daktar` | Core queue & staff actions | `issue_token`, `login`, `queue`, `doctor_next`, `doctor_snooze`, `dashboard` |
| `POST /api/chat` | Bangla / Banglish / English patient assistant | `chatInput` (or `message`), `sessionId`, `action: "loadPreviousSession"` |

### Optional Environment Variables
| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `8080` | HTTP server port |
| `HOST` | `127.0.0.1` | Bind host address |
| `GEMINI_API_KEY` | *(unset)* | Optional Gemini API key for LLM chat responses alongside rule-based triage & token lookup |
| `COUNTER_DEMO_PASS` | `demo1234` | Override Ticket Counter staff password |
| `DOCTOR_DEMO_PASS` | `demo1234` | Override Doctor Screen staff password |

---

## 🛠️ Tech Stack
- **Frontend:** HTML5, Tailwind CSS (CDN), Vanilla JavaScript, Browser SpeechSynthesis (`bn-BD` / Bangla TTS)
- **Backend:** Zero-dependency Node.js (`server.js`) + atomic JSON file persistence (`data/queue-db.json`)
- **Offline / Static Fallback:** Built-in `localStorage` queue engine when opened without a backend (e.g., GitHub Pages)

---

## 👨‍💻 Author
**MD. Fatin Ahamed**  
Computer Science & Engineering, BRAC University  
📩 `md.fatin.ahamed@g.bracu.ac.bd`
