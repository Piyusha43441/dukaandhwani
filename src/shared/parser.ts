import type { CommandIntent, InventoryItem, ParsedCommandResult } from './types';

const DEVANAGARI_DIGITS: Record<string, string> = {
  '०': '0',
  '१': '1',
  '२': '2',
  '३': '3',
  '४': '4',
  '५': '5',
  '६': '6',
  '७': '7',
  '८': '8',
  '९': '9',
};

const WORD_NUMBERS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  fifteen: 15,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  hundred: 100,
  ek: 1,
  एक: 1,
  do: 2,
  दो: 2,
  teen: 3,
  तीन: 3,
  char: 4,
  chaar: 4,
  चार: 4,
  panch: 5,
  paanch: 5,
  पांच: 5,
  पाँच: 5,
  chhe: 6,
  छह: 6,
  saat: 7,
  सात: 7,
  aath: 8,
  आठ: 8,
  nau: 9,
  नौ: 9,
  das: 10,
  दस: 10,
  bees: 20,
  बीस: 20,
  pachaas: 50,
  पचास: 50,
  sau: 100,
  सौ: 100,
  aadha: 0.5,
  आधा: 0.5,
  half: 0.5,
  dedh: 1.5,
  डेढ़: 1.5,
  dhai: 2.5,
  ढाई: 2.5,
};

const UNIT_ALIASES: Record<string, string> = {
  kg: 'kg',
  kgs: 'kg',
  kilo: 'kg',
  kilos: 'kg',
  kilogram: 'kg',
  kilograms: 'kg',
  किलो: 'kg',
  किग्रा: 'kg',
  g: 'g',
  gm: 'g',
  gms: 'g',
  gram: 'g',
  grams: 'g',
  ग्राम: 'g',
  l: 'L',
  ltr: 'L',
  liter: 'L',
  liters: 'L',
  litre: 'L',
  litres: 'L',
  लीटर: 'L',
  ml: 'ml',
  pkt: 'pkt',
  pkts: 'pkt',
  pack: 'pkt',
  packs: 'pkt',
  packet: 'pkt',
  packets: 'pkt',
  पैकेट: 'pkt',
  pcs: 'pcs',
  pc: 'pcs',
  piece: 'pcs',
  pieces: 'pcs',
  nag: 'pcs',
  पीस: 'pcs',
};

const STOP_WORDS_BEFORE_ITEM = new Set([
  'ka',
  'ke',
  'ki',
  'ko',
  'ne',
  'se',
  'aur',
  'and',
  'plus',
  'with',
  'for',
  'of',
  'in',
  'on',
  'mein',
  'me',
  'rupaye',
  'rupees',
  'rs',
  'inr',
  '₹',
  'का',
  'के',
  'की',
  'को',
  'ने',
  'और',
  'रुपये',
  'रुपए',
]);

export function normalizeDigitsAndWords(input: string): string {
  let out = input.replace(/[०-९]/g, (ch) => DEVANAGARI_DIGITS[ch] ?? ch);

  // Normalize standalone number words when not part of customer single-letter names like "A" or "B"
  const tokens = out.split(/(\s+|,|।)/);
  out = tokens
    .map((tok) => {
      const lower = tok.toLowerCase();
      if (Object.prototype.hasOwnProperty.call(WORD_NUMBERS, lower)) {
        return String(WORD_NUMBERS[lower]);
      }
      return tok;
    })
    .join('');

  return out;
}

export function stripWakeWord(rawText: string, wakeWords: string[] = []): {
  cleaned: string;
  wakeWordMatched: boolean;
} {
  const candidates = Array.from(
    new Set([
      ...wakeWords,
      'dukaandhwani',
      'dukan dhwani',
      'dukaan dhwani',
      'dukaandhani',
      'dukan dhvani',
      'dukaan dhvani',
      'dukan dhoni',
      'dukaan dhoni',
      'dukan dhani',
      'dukaan dhani',
      'dukan vani',
      'dukaan vani',
      'dukan bani',
      'dukaan bani',
      'do kaan dhwani',
      'hey dukaan',
      'ok dukaan',
      'hello dukaan',
      'दुकानध्वनि',
      'दुकान ध्वनि',
      'दुकान धनी',
      'दुकान वाणी',
      'xyz',
      'x y z',
      'x.y.z',
      'x why z',
      'एक्स वाई जेड',
      'एक्स वाई ज़ेड',
    ])
  )
    .map((w) => w.trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);

  const text = rawText.trim();

  for (const ww of candidates) {
    const escaped = ww.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // Match wake word at start (or after up to 3 brief conversational filler words)
    const regex = new RegExp(
      `^(?:(?:[\\w\\u0900-\\u097F]+\\s+){0,3})?${escaped}(?:\\b|(?=[\\s,.:;!?-]|$))[\\s,.:;!?-]*`,
      'i'
    );
    const m = text.match(regex);
    if (m) {
      const cleaned = text.slice(m[0].length).trim();
      return { cleaned, wakeWordMatched: true };
    }
  }

  return { cleaned: text, wakeWordMatched: false };
}

export function findMatchingInventoryItem(
  phrase: string,
  inventory: InventoryItem[]
): InventoryItem | undefined {
  const norm = phrase.toLowerCase().trim();
  if (!norm) return undefined;

  // Exact or alias match
  let bestMatch: { item: InventoryItem; score: number } | undefined;

  for (const item of inventory) {
    const terms = [item.name.toLowerCase(), ...item.aliases.map((a) => a.toLowerCase())];
    for (const term of terms) {
      if (norm === term) {
        return item;
      }
      if (norm.includes(term) || term.includes(norm)) {
        const score = Math.min(norm.length, term.length) / Math.max(norm.length, term.length);
        if (!bestMatch || score > bestMatch.score) {
          bestMatch = { item, score };
        }
      }
    }
  }

  return bestMatch && bestMatch.score >= 0.45 ? bestMatch.item : undefined;
}

function extractCustomerPhone(text: string): {
  phone?: string;
  remaining: string;
} {
  const phoneRegex =
    /(?:\b(?:mobile|mob|phone|ph|no\.?|number|मोबाइल|फ़ोन|फोन|नंबर)\s*[:#-]?\s*)?(?:\+?91[\s-]?)?(\d{5}[\s-]?\d{5}|\b\d{10}\b)/i;
  const m = text.match(phoneRegex);
  if (!m) return { remaining: text };

  const digits = m[1].replace(/\D/g, '');
  if (digits.length !== 10) return { remaining: text };

  const formatted = `${digits.slice(0, 5)}-${digits.slice(5)}`;
  const remaining = text.replace(m[0], ' ').replace(/\s{2,}/g, ' ').trim();
  return { phone: formatted, remaining };
}

function extractCustomerAddress(text: string): {
  address?: string;
  remaining: string;
} {
  // 1. Explicit keyword: "address ...", "pata ...", "पता ...", "lives at ...", "r/o ..."
  const explicitMatch = text.match(
    /\b(?:address|addr|pata|lives\s+at|resident\s+of|r\/o)\s*[:#-]?\s*([^,]+?)(?=,|\s+(?:\d+(?:\.\d+)?\s*(?:ka|ki|ke|rs|₹|rupaye|rupees|kg|kilo|pkt|packet|l|litre|udhar|udhari|credit|balance)|\b(?:udhar|udhari|credit|balance|amount|aur|and)\b)|$)/i
  );
  if (explicitMatch && explicitMatch[1].trim().length >= 3) {
    const address = explicitMatch[1].trim();
    const remaining = text.replace(explicitMatch[0], ' ').replace(/\s{2,}/g, ' ').trim();
    return { address, remaining };
  }

  // Hindi Devanagari "पता ..."
  const hindiMatch = text.match(
    /(?:पता)\s*[:#-]?\s*([^,]+?)(?=,|\s+(?:\d+\s*(?:का|की|रुपये|किलो|उधार|उधारी)|उधार|उधारी|और)|$)/i
  );
  if (hindiMatch && hindiMatch[1].trim().length >= 3) {
    const address = hindiMatch[1].trim();
    const remaining = text.replace(hindiMatch[0], ' ').replace(/\s{2,}/g, ' ').trim();
    return { address, remaining };
  }

  // 2. Comma-delimited onboarding format where address sits as a middle segment containing street/sector/road/nagar/colony/city clues
  const parts = text.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) {
    for (let i = 1; i < parts.length; i++) {
      const part = parts[i];
      if (
        /\b(?:road|rd|street|st|nagar|colony|sector|sec|chowk|bazar|bazaar|lane|gali|flat|house|floor|phase|block|vihar|puram|enclave|market|marg|plaza)\b/i.test(
          part
        ) &&
        !/\b(?:udhar|udhari|credit|jama|paid|kg|kilo|pkt|packet|litre|rupees|rupaye)\b/i.test(part)
      ) {
        const remaining = parts.filter((_, idx) => idx !== i).join(', ');
        return { address: part, remaining };
      }
    }
  }

  return { remaining: text };
}

function extractCustomerName(text: string, knownCustomerNames: string[]): string | undefined {
  // 0. Explicit onboarding prefix: "add customer <Name>", "new customer <Name>", "onboard <Name>", "customer <Name>"
  const onboardMatch = text.match(
    /^(?:add\s+customer|new\s+customer|onboard\s+customer|onboard|create\s+profile|naya\s+grahak|customer|नया\s+ग्राहक|ग्राहक)\s*[:#-]?\s*([A-Za-z\u0900-\u097F][A-Za-z\u0900-\u097F.\s]{0,30}?)(?=,|\s+(?:mobile|mob|phone|ph|address|pata|ko|ne|ka|with|balance|udhar|udhari|credit|\d)|$)/i
  );
  if (onboardMatch && onboardMatch[1].trim()) {
    return toTitlePreserveHonorific(onboardMatch[1].trim());
  }

  // 1. Check known customers mentioned in text (word-boundary safe for single letters like A, B, C)
  const sortedKnown = [...knownCustomerNames].sort((a, b) => b.length - a.length);
  for (const name of sortedKnown) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?:^|\\s|[,.])${escaped}(?=\\s|$|[,.]|'s)`, 'i');
    if (re.test(text)) {
      return name;
    }
  }

  // 2. Pattern: "<Name> ko ..." / "<Name> ne ..." / "<Name> ka ..." / "<Name> को ..." / "<Name> ने ..."
  const hindiPostpositionMatch = text.match(
    /^([A-Za-z\u0900-\u097F][A-Za-z\u0900-\u097F.\s]{0,30}?)\s+(?:ko|ne|ka|ki|ke|को|ने|का|की|के)\b/i
  );
  if (hindiPostpositionMatch) {
    const candidate = hindiPostpositionMatch[1].trim();
    if (candidate && !/^\d+$/.test(candidate)) {
      return toTitlePreserveHonorific(candidate);
    }
  }

  // 3. Pattern: "from <Name>" / "to <Name>" / "for <Name>"
  const englishPrepMatch = text.match(
    /\b(?:from|to|for|by)\s+([A-Za-z\u0900-\u097F][A-Za-z\u0900-\u097F.\s]{0,28}?)(?=\s+(?:on|for|paid|gave|bought|ka|ko|ne|\d)|$)/i
  );
  if (englishPrepMatch) {
    const candidate = englishPrepMatch[1].trim();
    if (
      candidate &&
      !/^(?:cash|udhar|udhari|credit|sale|stock|inventory|today)$/i.test(candidate)
    ) {
      return toTitlePreserveHonorific(candidate);
    }
  }

  // 4. Pattern: "<Name> paid <amount>" or "<Name> gave <amount>"
  const englishSubjectMatch = text.match(
    /^([A-Za-z\u0900-\u097F][A-Za-z\u0900-\u097F.\s]{0,28}?)\s+(?:paid|gave|returned|settled|owes|took|bought)\b/i
  );
  if (englishSubjectMatch) {
    const candidate = englishSubjectMatch[1].trim();
    if (candidate && !/^(?:i|we|customer|shopkeeper)$/i.test(candidate)) {
      return toTitlePreserveHonorific(candidate);
    }
  }

  // 5. Comma-first name pattern when onboarding details exist: "<Name>, ..."
  const commaFirst = text.match(/^([A-Za-z\u0900-\u097F][A-Za-z\u0900-\u097F.\s]{0,28}?)\s*,/);
  if (commaFirst && commaFirst[1].trim() && !/^\d+$/.test(commaFirst[1].trim())) {
    return toTitlePreserveHonorific(commaFirst[1].trim());
  }

  return undefined;
}

function toTitlePreserveHonorific(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .map((part) => {
      if (part.toLowerCase() === 'ji' || part === 'जी') return part.toLowerCase() === 'ji' ? 'ji' : 'जी';
      return part.charAt(0).toUpperCase() + part.slice(1);
    })
    .join(' ');
}

function extractExplicitAmount(text: string): number | undefined {
  // Match patterns like "200 ka udhari", "200 rs", "₹ 200", "200 rupees", "rs 200", "paid 200", "jama 200", "200 का उधार"
  const patterns = [
    /(?:₹|rs\.?|inr)\s*(\d+(?:\.\d+)?)/i,
    /(\d+(?:\.\d+)?)\s*(?:rupees|rupaye|rupaiye|rs\.?|inr|₹|रुपये|रुपए)/i,
    /(\d+(?:\.\d+)?)\s*(?:ka|ki|ke|का|की|के)\s*(?:udhar|udhari|udhaar|credit|khata|baki|baaki|उधार|उधारी|बाकी|सामान|bill|payment)/i,
    /(?:udhar|udhari|udhaar|credit|balance|paid|jama|payment|received|gave|उधार|उधारी|जमा)\s*(?:of|for|rs\.?|₹)?\s*(\d+(?:\.\d+)?)(?!\s*(?:kg|kilo|g|gm|gram|l|ltr|liter|litre|pkt|pack|packet|pcs|pc|किलो|ग्राम|लीटर|पैकेट))/i,
    /(\d+(?:\.\d+)?)\s*(?:jama|paid|received|udhar|udhari|credit|दिया|जमा|उधार|उधारी)/i,
  ];

  for (const pat of patterns) {
    const m = text.match(pat);
    if (m && m[1]) {
      const val = parseFloat(m[1]);
      if (!Number.isNaN(val) && val > 0 && val < 1_000_000_000) return val;
    }
  }

  return undefined;
}

function extractItemsFromText(
  text: string,
  inventory: InventoryItem[]
): Array<{ name: string; quantity: number; unit?: string }> {
  const results: Array<{ name: string; quantity: number; unit?: string }> = [];

  // Segment text by comma, "aur", "and", "और", "+"
  const segments = text.split(/(?:,|\band\b|\baur\b|\bplus\b|और|\+)/i);

  const unitPattern = Object.keys(UNIT_ALIASES)
    .sort((a, b) => b.length - a.length)
    .map((u) => u.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');

  for (const rawSeg of segments) {
    const seg = rawSeg.trim();
    if (!seg) continue;

    // Look for "<qty> [unit] <item>" inside segment
    const qtyUnitItemRe = new RegExp(
      `(\\d+(?:\\.\\d+)?)\\s*(${unitPattern})?\\s+([A-Za-z\\u0900-\\u097F][A-Za-z\\u0900-\\u097F\\s-]{1,35})`,
      'gi'
    );

    let match: RegExpExecArray | null;
    while ((match = qtyUnitItemRe.exec(seg)) !== null) {
      const qty = parseFloat(match[1]);
      const rawUnit = match[2]?.toLowerCase();
      const normalizedUnit = rawUnit ? UNIT_ALIASES[rawUnit] : undefined;
      const tailWords = match[3]
        .trim()
        .split(/\s+/)
        .filter((w) => !STOP_WORDS_BEFORE_ITEM.has(w.toLowerCase()));

      if (Number.isNaN(qty) || qty <= 0 || tailWords.length === 0) continue;

      // Skip if it's purely a rupee/udhar phrase like "200 ka udhari" when unit is absent
      const firstWordLower = tailWords[0].toLowerCase();
      if (
        !normalizedUnit &&
        /^(?:udhar|udhari|udhaar|credit|balance|jama|paid|rupees|rupaye|rs|का|की|को|उधार|उधारी|जमा|रुपये)$/i.test(
          firstWordLower
        )
      ) {
        continue;
      }

      // Try matching 2 words then 1 word against inventory
      let matchedInv: InventoryItem | undefined;
      let rawItemName = tailWords[0];

      if (tailWords.length >= 2) {
        const twoWord = `${tailWords[0]} ${tailWords[1]}`;
        matchedInv = findMatchingInventoryItem(twoWord, inventory);
        if (matchedInv) rawItemName = twoWord;
      }
      if (!matchedInv) {
        matchedInv = findMatchingInventoryItem(tailWords[0], inventory);
      }

      // Also check if any inventory alias appears anywhere in tailWords
      if (!matchedInv) {
        for (const w of tailWords) {
          const mItem = findMatchingInventoryItem(w, inventory);
          if (mItem) {
            matchedInv = mItem;
            rawItemName = w;
            break;
          }
        }
      }

      // If neither unit nor matched inventory item, avoid false positives like "200 Sharma"
      if (!matchedInv && !normalizedUnit) {
        continue;
      }

      // Clean trailing action verbs from item name if unmatched
      const cleanedName = matchedInv
        ? matchedInv.name
        : rawItemName
            .replace(/\b(?:bech|diya|de|do|bik|gaya|sold|add|karo|udhar|udhari|khata)\b/gi, '')
            .trim();

      if (!cleanedName) continue;

      results.push({
        name: cleanedName,
        quantity: qty,
        unit: normalizedUnit ?? matchedInv?.unit ?? 'pcs',
      });
    }
  }

  return results;
}

export function parseCommandLocally(
  rawText: string,
  inventory: InventoryItem[],
  knownCustomerNames: string[],
  wakeWords: string[] = []
): ParsedCommandResult {
  const { cleaned } = stripWakeWord(rawText, wakeWords);
  const normalizedRaw = normalizeDigitsAndWords(cleaned || rawText);

  // Extract 10-digit mobile number & address first so street numbers/phones never pollute amount/item extraction
  const { phone: customerPhone, remaining: afterPhone } = extractCustomerPhone(normalizedRaw);
  const { address: customerAddress, remaining: workingText } = extractCustomerAddress(afterPhone);

  const lower = workingText.toLowerCase();

  const items = extractItemsFromText(workingText, inventory);
  const customerName = extractCustomerName(workingText, knownCustomerNames);
  const explicitAmount = extractExplicitAmount(workingText);

  // Determine intent
  let intent: CommandIntent = 'unknown';

  const isQuery =
    /\b(?:kitna|kitni|kitne|how much|balance|hisab|hisaab|left|remaining|status|check|batao|bata|कितना|कितनी|हिसाब|बाकी है|बचा)\b/i.test(
      lower
    ) &&
    !/\b(?:bech|sold|add|jama|paid|diya|udhar|udhari|onboard|customer|उधार|उधारी|जमा|बेच)\b/i.test(
      lower
    );

  const isUdharPayment =
    /\b(?:jama|paid|pay|received|returned|wapas|waapas|settled|clear|payment|दिया|जमा|वापस|चुका)\b/i.test(
      lower
    ) &&
    !/\b(?:udhar diya|udhari diya|udhar de|udhari de|credit sale|on credit|उधार दिया)\b/i.test(
      lower
    ) &&
    (Boolean(customerName) || /\b(?:udhar|udhari|khata|hisab|उधार|उधारी)\b/i.test(lower));

  const isUdharCredit =
    /\b(?:udhar|udhari|udhaar|credit|khata|baaki|baki|likh|likho|उधार|उधारी|खाता|बाकी)\b/i.test(
      lower
    ) && !isUdharPayment;

  const isExplicitOnboard =
    Boolean(customerPhone || customerAddress) ||
    /\b(?:add\s+customer|new\s+customer|onboard|create\s+profile|naya\s+grahak|नया\s+ग्राहक)\b/i.test(
      lower
    );

  const isStockAdd =
    /\b(?:stock|inventory|restock|add|kharida|khareeda|aaya|brought|purchased|स्टॉक|खरीदा|आया|जोड़)\b/i.test(
      lower
    ) &&
    !isExplicitOnboard &&
    !/\b(?:bech|bik|sold|sale|udhar|udhari|customer|बेच|बिक|उधार)\b/i.test(lower);

  const isCashSale =
    /\b(?:bech|bik|sold|sale|sell|cash|bikri|बेच|बेचा|बिक|बिका)\b/i.test(lower) ||
    (!isUdharCredit &&
      !isUdharPayment &&
      !isExplicitOnboard &&
      !isStockAdd &&
      !isQuery &&
      items.length > 0);

  if (isQuery) {
    intent = customerName ? 'query_balance' : 'query_stock';
  } else if (isUdharPayment) {
    intent = 'udhar_payment';
  } else if (isUdharCredit) {
    intent = 'udhar_credit';
  } else if (isExplicitOnboard && customerName) {
    intent = explicitAmount || items.length > 0 ? 'udhar_credit' : 'customer_onboard';
  } else if (isStockAdd) {
    intent = 'stock_add';
  } else if (isCashSale) {
    intent = 'cash_sale';
  }

  return {
    intent,
    customerName,
    customerPhone,
    customerAddress,
    explicitAmount,
    items,
    note: cleaned || rawText,
    parserUsed: 'local',
    confidence: intent === 'unknown' ? 0.2 : 0.9,
  };
}
