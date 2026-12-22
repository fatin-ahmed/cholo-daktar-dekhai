# 🏥 Cholo Daktar Dekhai
### *Less Waiting. Better Care. For Everyone.*

Imagine walking into a busy hospital in Bangladesh.  
You stand in a long line just to get a paper serial slip. Then you sit for hours, unsure when your turn will come—afraid to even step away for water in case you miss your name.

**Cholo Daktar Dekhai** fixes that. It is a simple, smart hospital serial system built for **every patient**—whether they use a modern smartphone or a basic button phone.

---

## 💡 How It Helps Every Patient

- **📱 Have a Smartphone?**  
  Scan a QR code on the hospital wall, type how you feel (in Bangla, Banglish, or English), and instantly get your serial number, room number, and live waiting time—**completely free**.

- **📞 Have a Basic Button Phone?**  
  Give your mobile number at the ticket counter in 10 seconds. The system sends you a **Bangla SMS** with your serial number and tells you when your turn is close (~0.35 BDT per message).

---

## ✨ What’s Inside the App

1. **🧑‍🤝‍🧑 Patient Page**  
   Patients type simple symptoms like *"jor"*, *"buk byatha"*, or *"shishu jor"*, and the system automatically guides them to the right doctor's room and shows how many people are ahead.

2. **💬 Smart Bangla Chat Helper**  
   A friendly chat bubble sits in the corner of the screen. Patients can ask in Bangla which room to visit or check their current serial number anytime.

3. **🎫 10-Second Ticket Counter**  
   Counter staff sign in and quickly register walk-in patients so the line moves fast without paper chaos.

4. **🩺 Doctor’s Screen**  
   Doctors can call the next patient with one click, play a **Bangla voice announcement**, or use **Smart Snooze**—which gently moves a delayed patient 3 spots back instead of cancelling their turn.

5. **📊 Hospital Admin Dashboard**  
   Shows the hospital manager how many patients checked in today, how much shorter the counter line became, and every Bangla SMS sent.

---

## 🚀 Run Locally (Live Server + Bangla Chatbot)

1. Open a terminal in the project root folder and start the zero-dependency Node.js server:
   ```bash
   node server.js
   ```
   *(Or `npm start`. Optional: set `GEMINI_API_KEY` before starting if you want Gemini LLM replies in addition to the built-in smart Bangla/Banglish patient assistant.)*
2. Open **`http://127.0.0.1:8080/`** in your browser.
   - The header badge will show **`Local Node.js Live`**, all tokens & Bangla SMS logs persist in `data/queue-db.json`, and the bottom-right Bangla Patient Assistant widget connects live to `/api/chat`.
   - You can also open **`index.html`** directly for standalone local browser mode.
3. Staff demo logins:

| Screen | Staff ID | Password |
| :--- | :--- | :--- |
| Ticket Counter | `CNT-102` | `demo1234` |
| Doctor Screen | `DOC-2041` | `demo1234` |

---

## 🛠️ Built With
- **Design & Web App:** HTML, Tailwind CSS, JavaScript
- **Live Backend & Bangla Chatbot:** Zero-dependency Node.js (`server.js`) + JSON persistence (`data/queue-db.json`)

---

## 👨‍💻 Created By
**MD. Fatin Ahamed**  
Computer Science & Engineering, BRAC University  
📩 `md.fatin.ahamed@g.bracu.ac.bd`
