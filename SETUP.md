# Multi-Agent Train Booking — Setup Guide

Ek developer is document ko padh kar project ko **scratch se** rebuild kar sakta hai. Saara third-party API, server setup, aur WhatsApp integration step-by-step diya hai.

---

## 1. Project kya karta hai

Ek **multi-agent travel booking demo** hai jisme 4 AI agents (Grok LLM se powered) milke kaam karte hain:

| Agent | Kaam |
|---|---|
| **Orchestrator** | User ki request samajh kar tasks me todhta hai |
| **Search** | Train options dhoondhta hai (mock data) |
| **Evaluator** | Best option pick karta hai |
| **Booking** | Final booking confirm karta hai (mock PNR) |

Do interfaces hain:
1. **Browser UI** — `index.html` se agents ko trigger karna
2. **WhatsApp Bot** — Twilio sandbox ke through user WhatsApp pe message bhejta hai, full pipeline chalti hai, reply WhatsApp pe wapas aata hai

---

## 2. Tech Stack

- **Backend:** Node.js + Express (ES modules, `"type": "module"`)
- **LLM:** xAI Grok (`grok-3-mini`) — OpenAI SDK ke through call hota hai (compatible API)
- **WhatsApp:** Twilio WhatsApp Sandbox
- **Frontend:** Plain HTML/CSS/JS (single `index.html` file)

---

## 3. Prerequisites

- Node.js v18+ (ES modules ke liye)
- Ek public URL service (WhatsApp webhook ke liye) — **ngrok** recommended
- Accounts:
  - [xAI / Grok API](https://x.ai) — API key chahiye
  - [Twilio](https://www.twilio.com) — Free trial chalega
  - WhatsApp installed phone (sandbox join karne ke liye)

---

## 4. Third-Party API Setup

### 4.1 xAI Grok API Key

1. https://console.x.ai pe sign up karein
2. **API Keys** section me jaa kar new key generate karein
3. Key format: `xai-XXXXXXXXXXXXXXXXXXXXXXXX`
4. Save kar lein — baad me `.env` me daalni hai

**Base URL:** `https://api.x.ai/v1` (OpenAI SDK compatible)
**Model used:** `grok-3-mini`

### 4.2 Twilio WhatsApp Sandbox

1. https://www.twilio.com/try-twilio pe free account banayein
2. Console → **Messaging** → **Try it out** → **Send a WhatsApp message**
3. Sandbox number milega: `whatsapp:+14155238886`
4. Aapko ek **join code** dikhega (e.g. `join silver-monkey`)
5. Apne phone se WhatsApp khol ke us number pe woh join code bhejein
6. Sandbox active ho jayega

**Credentials chahiye honge** (Console → Account Info):
- **Account SID:** `ACxxxxxxxxxxxxx...`
- **Auth Token:** Console se reveal karke copy karein

---

## 5. Local Server Setup

### 5.1 Project structure

```
multi-agent-demo/
├── server.js           # Express server + agents + Twilio webhook
├── index.html          # Browser UI
├── package.json
└── .env                # API keys (gitignore me daalein!)
```

### 5.2 `package.json`

```json
{
  "name": "multi-agent-demo",
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "start": "node server.js"
  },
  "dependencies": {
    "@anthropic-ai/sdk": "^0.39.0",
    "cors": "^2.8.5",
    "dotenv": "^16.0.0",
    "express": "^4.18.0",
    "openai": "^6.39.0",
    "twilio": "^6.0.2"
  }
}
```

### 5.3 Install

```bash
cd multi-agent-demo
npm install
```

### 5.4 `.env` file banayein

> **IMPORTANT:** `server.js` me abhi credentials hardcoded hain — production me `.env` me move karein.

```env
GROK_API_KEY=xai-xxxxxxxxxxxxxxxxxxxxx
TWILIO_SID=ACxxxxxxxxxxxxxxxxxxxxxxxxxxx
TWILIO_TOKEN=your_twilio_auth_token_here
TWILIO_WA_NUMBER=whatsapp:+14155238886
PORT=3333
```

Aur `server.js` ke top pe add karein:

```js
import "dotenv/config";
const GROK_API_KEY = process.env.GROK_API_KEY;
const TWILIO_SID = process.env.TWILIO_SID;
const TWILIO_TOKEN = process.env.TWILIO_TOKEN;
const TWILIO_WA_NUMBER = process.env.TWILIO_WA_NUMBER;
```

### 5.5 Run

```bash
npm start
```

Output:
```
Server running at http://localhost:3333
WhatsApp webhook: http://localhost:3333/whatsapp
```

Browser me `http://localhost:3333` open karein.

---

## 6. WhatsApp Webhook Setup (ngrok)

Twilio ko aapke local server tak public URL chahiye.

### 6.1 ngrok install

https://ngrok.com/download → install → signup → authtoken add karein.

### 6.2 Tunnel start karein

```bash
ngrok http 3333
```

Output:
```
Forwarding  https://abcd-1234.ngrok-free.app -> http://localhost:3333
```

### 6.3 Twilio me webhook configure karein

1. Twilio Console → **Messaging** → **Try it out** → **WhatsApp Sandbox**
2. **"WHEN A MESSAGE COMES IN"** field me daalein:
   ```
   https://abcd-1234.ngrok-free.app/whatsapp
   ```
3. Method: **POST**
4. **Save**

### 6.4 Test

Apne WhatsApp se sandbox number ko message bhejein:
```
Delhi se Mumbai, 1 June, 3A class
```

Reply me booking confirmation aana chahiye.

---

## 7. API Endpoints

| Method | Path | Body | Description |
|---|---|---|---|
| `POST` | `/api/agent` | `{agentType, message, context?}` | Single agent chalata hai (UI ke liye) |
| `POST` | `/whatsapp` | Twilio form data | Full pipeline + WhatsApp reply |

`agentType` values: `orchestrator`, `search`, `evaluator`, `booking`

---

## 8. Agent Pipeline Flow

```
User Message
    ↓
Orchestrator (plan banao)
    ↓
Search (train options)
    ↓
Evaluator (best pick karo)
    ↓
Booking (confirm + PNR)
    ↓
WhatsApp reply
```

Har agent Grok API ko system prompt + user message ke saath call karta hai aur **raw JSON** return karta hai (markdown strip kiya jaata hai).

---

## 9. Common Issues

| Problem | Fix |
|---|---|
| `EADDRINUSE :::3333` | Purana process band karein ya `PORT` change karein |
| WhatsApp reply nahi aaya | ngrok URL Twilio me update karein, sandbox join hai check karein |
| Grok 401 error | API key galat hai — regenerate karein |
| Twilio "channel not found" | `from` number ke aage `whatsapp:+` prefix check karein |
| JSON parse fail | Grok ne markdown wrap kiya — `server.js` me already strip ho raha hai |

---

## 10. Production Checklist

- [ ] Hardcoded keys hata kar `.env` use karein
- [ ] `.env` ko `.gitignore` me daalein
- [ ] Twilio sandbox se production WhatsApp Business API pe move karein
- [ ] Mock train data ki jagah real API (IRCTC/RailYatri) integrate karein
- [ ] Rate limiting + auth add karein
- [ ] Webhook signature verify karein (Twilio `X-Twilio-Signature`)
- [ ] Error logging (Sentry / Winston)
- [ ] HTTPS deploy (Render / Railway / Fly.io)

---

## 11. Quick Start (TL;DR)

```bash
git clone <repo>
cd multi-agent-demo
npm install
cp .env.example .env   # fill keys
npm start
# Naya terminal:
ngrok http 3333
# Twilio sandbox me ngrok URL + /whatsapp daalein
```

Done. Browser ya WhatsApp se test karein.
