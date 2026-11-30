# Silai Saathi · सिलाई साथी

**A voice-first order book for India's neighbourhood tailors, built with Wispr Flow.**

A tailor's hands are full of measuring tape, chalk and fabric. Today their orders live in a notebook, on paper slips and in memory. With Silai Saathi the tailor simply speaks, in Hindi, English or Hinglish:

> "Riya ka blue suit banana hai. Chest 36, waist 30, sleeves 22, neck round, Friday tak."

Silai Saathi turns that into a structured order, reads it back ("Riya, blue suit. Chest 36, waist 30, sleeve 22 inch. Round neck. Delivery Friday, 4 December. Sahi hai?"), takes spoken corrections ("nahi, waist 31"), and saves on "haan". Later the tailor asks "Kal kin customers ki delivery hai?" or "Riya ke naap kya the?" and hears the answer.

## Quick start

```bash
git clone <this repo>
cd silai-saathi
docker compose up --build
```

Open **http://localhost:3000**. No keys, no `.env` file needed. Sample orders are loaded on first start so lookups work straight away.

Without Docker (Node 18 or newer, no packages to install):

```bash
npm start        # http://localhost:3000
npm test         # 20 parser and conversation tests
```

## Three ways to speak to it

| Way | Needs | How |
|---|---|---|
| **Wispr Flow app** (main demo path) | Wispr Flow on Mac, Windows, iPhone or Android | Click the box at the bottom, hold your Wispr Flow key (Fn on Mac, Ctrl+Win on Windows) and speak. Flow types clean Hinglish into the box; Silai Saathi answers as soon as you stop. |
| **Wispr Flow API** | `WISPR_API_KEY` in `.env` (optional, invite-only from platform.wisprflow.ai) | Tap the mic. Audio is recorded as 16 kHz WAV and sent through the server to the Wispr Flow API, with tailoring words and your customer names as dictionary context. |
| **Browser speech** | Chrome or Edge | Tap the mic. Used automatically when no Wispr key is set. Choose Hinglish (en-IN) or Hindi (hi-IN) in Settings. |

You can also type in the box and press Enter, or tap the "Try saying" examples.

## The voice flow

1. **New order:** say the order in one go. Name, garment, colour, fabric, measurements, design notes (round neck, full sleeves, astar), delivery date, advance and phone are pulled out.
2. **Missing details:** it asks one question at a time: "Customer ka naam kya hai?", "Delivery kab tak chahiye?"
3. **Read-back:** every order is read back before saving. Nothing is saved without a spoken "haan / theek hai / yes".
4. **Corrections:** "nahi, waist 31" changes only that number and reads back only the change. "Galat hai, pehle wala theek tha" undoes it.
5. **Lookups:** "Kal kin customers ki delivery hai?", "Aaj ki deliveries" (also lists late orders), "Riya ke last suit ki measurements kya thi?", "Sharma ji ka order kab tak ready hona tha?"
6. **Updates:** "Riya ka suit ready hai" then "WhatsApp bhejoon?" → opens a pre-filled WhatsApp message. "Meena ka blouse le gayi" marks delivered and says the balance. "Amit ne 500 advance diya" records payment.
7. **Repeat customers:** "Meena ka ek aur blouse, Friday tak" reuses Meena's last measurements.

## When things go wrong

- **Noise:** mic opened with noise suppression, echo cancellation and a high-pass filter for machine hum. A live level meter shows the mic is hearing. Silence or low-confidence speech gets "Awaaz saaf nahi aayi, phir se boliye" instead of a guess.
- **Numbers:** Hindi and English number words and fractions work ("chhattis" = 36, "saadhe baais" = 22.5, "sava 24" = 24.25). Values outside a normal range are checked: "Waist 300 hai ya 30?"
- **Accents and mixed language:** Wispr Flow handles Hinglish dictation; the parser accepts Roman Hinglish, English and Devanagari (हिंदी speech is transliterated), and tailoring words like bazu, gala, mohri, kamar, astar.
- **Same name:** "Priya ke naap batao" → "Priya Sharma ya Priya Verma?"
- **Interruptions:** "ruko" or "cancel" pauses the order and keeps a draft; "draft wapas lao" resumes.
- **No internet:** orders and changes are kept on the phone and synced when the connection returns. The app shell works offline.
- **Voice fails completely:** every field on the order card can be edited by tap, with a Save button.
- **Replies:** short, spoken aloud with an Indian voice, in the language the tailor used (Hinglish in, Hinglish out; English in, English out).

## How it is built

```
server.js           Node HTTP server, no dependencies: static files, orders API, Wispr Flow API proxy
public/parser.js    Hinglish understanding: numbers, measurements, garments, dates, names, intents
public/dialog.js    Conversation engine: missing fields, read-back, corrections, undo, lookups, updates
public/audio.js     Mic session: noise suppression, level meter, end-of-speech detection, 16 kHz WAV
public/app.js       UI: Wispr Flow box, mic, speech replies, order card, delivery lists, offline queue
test/               node:test suites for the parser and the conversation
```

The understanding runs on the device with rules, not a paid AI model, so it is instant, free and works offline. Speech-to-text comes from Wispr Flow (app or API) or the browser.

### API

| Method | Path | |
|---|---|---|
| GET | `/api/config` | Whether a Wispr key is set |
| GET / POST | `/api/orders` | List / create orders |
| PATCH / DELETE | `/api/orders/:id` | Update / delete an order |
| POST | `/api/wispr/transcribe` | `{ audio: base64 16 kHz WAV }` → `{ text }` via Wispr Flow (503 "WISPR_API_KEY not set" without a key) |
| POST | `/api/reset-demo` | Reload the sample orders |

### Environment (all optional)

See `.env.example`: `WISPR_API_KEY`, `WISPR_API_URL`, `SHOP_NAME`, `SEED_DEMO`, `PORT`.

## Notes

- Mic access in browsers needs `localhost` or HTTPS. For a phone on the same Wi-Fi, use the Wispr Flow app with the text box, or put the app behind HTTPS.
- Data is stored in `data/orders.json` (a Docker volume when run with Compose).

Built for the Scaler HackOS × Wispr Flow hackathon, Round 2.
