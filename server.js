import "dotenv/config";
import OpenAI from "openai";
import twilio from "twilio";
import express from "express";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: false })); // Twilio sends form data
app.use(express.static(__dirname));

// --- Credentials (from environment) ---
const GROK_API_KEY     = process.env.GROK_API_KEY;
const TWILIO_SID       = process.env.TWILIO_SID;
const TWILIO_TOKEN     = process.env.TWILIO_TOKEN;
const TWILIO_WA_NUMBER = process.env.TWILIO_WA_NUMBER || "whatsapp:+14155238886";

if (!GROK_API_KEY || !TWILIO_SID || !TWILIO_TOKEN) {
  console.error("Missing env vars. Set GROK_API_KEY, TWILIO_SID, TWILIO_TOKEN in .env");
  process.exit(1);
}

// --- Clients ---
const grok = new OpenAI({ apiKey: GROK_API_KEY, baseURL: "https://api.x.ai/v1" });
const twilioClient = twilio(TWILIO_SID, TWILIO_TOKEN);
const MessagingResponse = twilio.twiml.MessagingResponse;

const MODEL = "grok-3-mini";

// --- Agent definitions ---
const AGENTS = {
  orchestrator: {
    name: "Orchestrator Agent",
    prompt: `You are an Orchestrator Agent in a multi-agent travel booking system.
Analyze the user's travel request and break it into a clear plan.
Output raw JSON only (no markdown, no code blocks):
{
  "summary": "brief summary of what user wants",
  "tasks": [
    {"agent": "search", "instruction": "what to search"},
    {"agent": "evaluator", "instruction": "what to evaluate"},
    {"agent": "booking", "instruction": "what to book"}
  ]
}`,
  },
  search: {
    name: "Search Agent",
    prompt: `You are a Search Agent. You find available train options.
Return 3 realistic mock train options as raw JSON only (no markdown, no code blocks):
{
  "results": [
    {"train": "Rajdhani Express 12951", "departure": "06:00", "arrival": "22:00", "duration": "16h", "class": "3A", "seats": 12, "price": 1450},
    {"train": "Shatabdi Express 12009", "departure": "08:30", "arrival": "18:30", "duration": "10h", "class": "CC", "seats": 4, "price": 980},
    {"train": "Duronto Express 12213", "departure": "23:00", "arrival": "11:00", "duration": "12h", "class": "SL", "seats": 28, "price": 650}
  ]
}`,
  },
  evaluator: {
    name: "Evaluator Agent",
    prompt: `You are an Evaluator Agent. Analyze train options and pick the best one.
Consider: seat availability, price-to-comfort ratio, journey time.
Return raw JSON only (no markdown, no code blocks):
{
  "best_option": "train name here",
  "reason": "clear explanation why this is best",
  "score": {"value": 8.5, "out_of": 10},
  "alternatives": "brief note on other options"
}`,
  },
  booking: {
    name: "Booking Agent",
    prompt: `You are a Booking Agent. Confirm the booking details.
Return raw JSON only (no markdown, no code blocks):
{
  "status": "CONFIRMED",
  "pnr": "randomly generated 10-digit PNR number",
  "train": "train name",
  "seat": "coach and berth e.g. B2-32 (Lower)",
  "passenger": "Passenger",
  "fare": 1450,
  "message": "Booking confirmed! Ticket sent to registered mobile."
}`,
  },
};

// --- Helper: call one agent ---
async function callAgent(agentType, message, context = null) {
  const agent = AGENTS[agentType];
  const userMsg = context ? `${message}\n\nContext: ${JSON.stringify(context)}` : message;

  const response = await grok.chat.completions.create({
    model: MODEL,
    max_tokens: 1024,
    messages: [
      { role: "system", content: agent.prompt },
      { role: "user", content: userMsg },
    ],
  });

  const raw = response.choices[0].message.content.trim();
  const cleaned = raw.replace(/^```(?:json)?\n?/i, "").replace(/\n?```$/, "").trim();
  try { return JSON.parse(cleaned); } catch { return { text: cleaned }; }
}

// --- Helper: run full pipeline ---
async function runPipeline(query) {
  const orch   = await callAgent("orchestrator", query);
  const search = await callAgent("search", orch.tasks?.[0]?.instruction || query);
  const trains = search.results || [];
  const eval_  = await callAgent("evaluator", orch.tasks?.[1]?.instruction || "Pick best", { trains });
  const book   = await callAgent("booking", orch.tasks?.[2]?.instruction || "Book best", {
    train: eval_.best_option,
    fare: trains.find(t => t.train === eval_.best_option)?.price,
  });
  return { orch, search, eval: eval_, book };
}

// --- API: browser UI ---
app.post("/api/agent", async (req, res) => {
  const { agentType, message, context } = req.body;
  if (!AGENTS[agentType]) return res.status(400).json({ error: "Unknown agent type" });
  try {
    const result = await callAgent(agentType, message, context);
    res.json({ agent: AGENTS[agentType].name, result });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- WhatsApp Webhook (Twilio calls this) ---
app.post("/whatsapp", async (req, res) => {
  const userMsg = req.body.Body?.trim();
  const rawFrom = req.body.From || "";
const from = (rawFrom.startsWith("whatsapp:+") ? rawFrom : rawFrom.replace("whatsapp:", "whatsapp:+")).replace("whatsapp:+ ", "whatsapp:+");
  const twiml   = new MessagingResponse();

  if (!userMsg) {
    twiml.message("Namaste! Train booking ke liye likho:\n*Delhi se Mumbai, 1 June, 3A class*");
    return res.type("text/xml").send(twiml.toString());
  }

  // Acknowledge immediately
  twiml.message("🤖 Agents kaam pe lag gaye hain... thoda wait karo!");
  res.type("text/xml").send(twiml.toString());

  // Run pipeline in background, then send result
  try {
    const { eval: evaluation, book } = await runPipeline(userMsg);

    const msg =
`✅ *Booking Confirmed!*

🚂 *Train:* ${book.train}
🎫 *PNR:* ${book.pnr}
💺 *Seat:* ${book.seat}
💰 *Fare:* ₹${book.fare}

📊 *Best choice kyun?*
${evaluation.reason}

_Yeh ek demo booking hai._`;

    await twilioClient.messages.create({
      from: TWILIO_WA_NUMBER,
      to: from,
      body: msg,
    });
  } catch (err) {
    await twilioClient.messages.create({
      from: TWILIO_WA_NUMBER,
      to: from,
      body: `❌ Error: ${err.message}`,
    });
  }
});

const PORT = process.env.PORT || 3333;
app.listen(PORT, () =>
  console.log(`Server running at http://localhost:${PORT}\nWhatsApp webhook: http://localhost:${PORT}/whatsapp`)
);
