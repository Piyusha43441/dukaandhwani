# DukaanDhwani

**DukaanDhwani** is a local, voice-first bookkeeping and inventory management application built for small businesses and shopkeepers. It combines a continuous wake-word voice listener with three integrated modules—**Udhar Khata** (credit ledger), **Cash / Payment Khata**, and **Storage / Inventory**—supporting English, Hindi, and Hinglish commands out of the box without requiring any external API keys.

## Quick Start with Docker Compose (Single Command)

DukaanDhwani starts immediately with zero required `.env` files or secret keys:

```bash
docker compose up --build
```

Once running, open your browser at:

```
http://localhost:3000
```

### Optional Configuration

If you want to customize the port, default wake word, or optionally enable Gemini AI-assisted parsing for complex phrases:

1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Edit `.env` as needed:
   - `PORT=3000` — Host port exposed by Docker Compose.
   - `WAKE_WORD=DukaanDhwani` — Default wake word (also listens for `XYZ`).
   - `GEMINI_API_KEY=` — Optional. If omitted, DukaanDhwani automatically uses its built-in multilingual English/Hindi/Hinglish parser and shows `"Key not set"` on the optional AI parser toggle without crashing.

## Local Development (Without Docker)

```bash
npm install
npm run dev
```

Visit `http://localhost:3000`.

## Supported Voice & Text Commands

- **Cash Sale (auto-calculates from unit price & deducts inventory):**
  - `"DukaanDhwani 5 kg atta bech diya"`
  - `"Sold 3 packets biscuit and 2 kg rice"`
  - `"5 किलो चावल बेच दिया"`
- **Udhar / Credit Entry (updates customer balance & deducts matching stock):**
  - `"Sharma ji ko 200 ka udhari, 2 kg atta aur 2 kg chawal"`
  - `"XYZ A ko 150 ka udhar"`
  - `"शर्मा जी को 200 का उधार, 2 किलो आटा और 2 किलो चावल"`
- **Udhar Payment / Jama (reduces customer balance & logs cash receipt):**
  - `"Sharma ji ne 100 jama kiye"`
  - `"Verma ji paid 180"`
- **Stock Restock:**
  - `"10 kg atta stock add karo"`
  - `"Restock 20 packets biscuit"`
- **Balance & Stock Queries:**
  - `"Sharma ji ka hisab kitna hai"`
  - `"Atta kitna bacha hai"`
