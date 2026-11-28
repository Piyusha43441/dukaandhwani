import 'dotenv/config';
import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import {
  findMatchingInventoryItem,
  parseCommandLocally,
  stripWakeWord,
} from './src/shared/parser';
import { DUKAAN_DHWANI_SYSTEM_INSTRUCTION } from './src/shared/systemConfig';
import type {
  BillAttachment,
  CashTransaction,
  CommandLog,
  InventoryItem,
  LedgerState,
  ParsedCommandResult,
  ParsedLineItem,
  UdharCustomer,
  UnitType,
} from './src/shared/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'dukaandhwani.json');
const DEFAULT_WAKE_WORD = process.env.WAKE_WORD?.trim() || 'DukaanDhwani';

function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY');
}

function getInitialSeedState(): LedgerState {
  const now = new Date().toISOString();
  const earlier1 = new Date(Date.now() - 1000 * 60 * 95).toISOString();
  const earlier2 = new Date(Date.now() - 1000 * 60 * 210).toISOString();
  const yesterday = new Date(Date.now() - 1000 * 60 * 60 * 22).toISOString();

  const inventory: InventoryItem[] = [
    {
      id: 'inv-atta',
      name: 'Atta (Wheat Flour)',
      aliases: ['atta', 'aata', 'flour', 'wheat', 'ashirvaad', 'आटा'],
      quantity: 50,
      unit: 'kg',
      unitPrice: 42,
      lowStockThreshold: 10,
      updatedAt: now,
    },
    {
      id: 'inv-rice',
      name: 'Rice (Chawal)',
      aliases: ['rice', 'chawal', 'basmati', 'चावल'],
      quantity: 40,
      unit: 'kg',
      unitPrice: 65,
      lowStockThreshold: 10,
      updatedAt: now,
    },
    {
      id: 'inv-biscuits',
      name: 'Biscuits',
      aliases: ['biscuit', 'biscuits', 'biskut', 'parle', 'parle-g', 'बिस्कुट'],
      quantity: 35,
      unit: 'pkt',
      unitPrice: 10,
      lowStockThreshold: 12,
      updatedAt: now,
    },
    {
      id: 'inv-oil',
      name: 'Mustard Oil (Tel)',
      aliases: ['oil', 'tel', 'sarso tel', 'mustard oil', 'तेल'],
      quantity: 18,
      unit: 'L',
      unitPrice: 155,
      lowStockThreshold: 6,
      updatedAt: now,
    },
    {
      id: 'inv-dal',
      name: 'Toor Dal',
      aliases: ['dal', 'daal', 'toor dal', 'arhar', 'दाल'],
      quantity: 24,
      unit: 'kg',
      unitPrice: 140,
      lowStockThreshold: 8,
      updatedAt: now,
    },
    {
      id: 'inv-sugar',
      name: 'Sugar (Cheeni)',
      aliases: ['sugar', 'cheeni', 'chini', 'shakkar', 'चीनी'],
      quantity: 30,
      unit: 'kg',
      unitPrice: 46,
      lowStockThreshold: 8,
      updatedAt: now,
    },
    {
      id: 'inv-tea',
      name: 'Tea Leaves (Chai Patti)',
      aliases: ['tea', 'chai', 'chai patti', 'चाय', 'चाय पत्ती'],
      quantity: 8,
      unit: 'pkt',
      unitPrice: 120,
      lowStockThreshold: 10,
      updatedAt: now,
    },
    {
      id: 'inv-milk',
      name: 'Milk (Doodh)',
      aliases: ['milk', 'doodh', 'dudh', 'दूध'],
      quantity: 16,
      unit: 'L',
      unitPrice: 60,
      lowStockThreshold: 8,
      updatedAt: now,
    },
  ];

  const udharCustomers: UdharCustomer[] = [
    {
      id: 'cust-sharma',
      name: 'Sharma ji',
      createdAt: yesterday,
      phone: '98765-43210',
      address: '14 Shastri Nagar, Near Water Tank',
      upiId: 'sharmaji@okaxis',
      balance: 450,
      updatedAt: earlier1,
      entries: [
        {
          id: 'ue-1',
          date: earlier1,
          type: 'credit',
          amount: 450,
          items: [
            {
              inventoryId: 'inv-dal',
              name: 'Toor Dal',
              quantity: 2,
              unit: 'kg',
              unitPrice: 140,
              lineTotal: 280,
              matched: true,
            },
            {
              inventoryId: 'inv-oil',
              name: 'Mustard Oil (Tel)',
              quantity: 1,
              unit: 'L',
              unitPrice: 155,
              lineTotal: 155,
              matched: true,
            },
          ],
          note: 'Monthly ration credit (2 kg Toor Dal, 1 L Oil + misc)',
          source: 'manual',
        },
      ],
    },
    {
      id: 'cust-a',
      name: 'A',
      createdAt: yesterday,
      phone: '98112-30490',
      address: 'Block B, Main Market Lane',
      upiId: 'cust.a@ybl',
      balance: 220,
      updatedAt: earlier2,
      entries: [
        {
          id: 'ue-2',
          date: earlier2,
          type: 'credit',
          amount: 220,
          items: [
            {
              inventoryId: 'inv-rice',
              name: 'Rice (Chawal)',
              quantity: 2,
              unit: 'kg',
              unitPrice: 65,
              lineTotal: 130,
              matched: true,
            },
            {
              inventoryId: 'inv-sugar',
              name: 'Sugar (Cheeni)',
              quantity: 2,
              unit: 'kg',
              unitPrice: 46,
              lineTotal: 92,
              matched: true,
            },
          ],
          note: '2 kg Rice and 2 kg Sugar on credit',
          source: 'manual',
        },
      ],
    },
    {
      id: 'cust-b',
      name: 'B',
      createdAt: yesterday,
      phone: '97554-11220',
      address: 'Sector 4, Railway Road',
      balance: 140,
      updatedAt: yesterday,
      entries: [
        {
          id: 'ue-3',
          date: yesterday,
          type: 'credit',
          amount: 240,
          items: [
            {
              inventoryId: 'inv-tea',
              name: 'Tea Leaves (Chai Patti)',
              quantity: 2,
              unit: 'pkt',
              unitPrice: 120,
              lineTotal: 240,
              matched: true,
            },
          ],
          note: '2 pkt Tea Leaves',
          source: 'manual',
        },
        {
          id: 'ue-4',
          date: earlier2,
          type: 'payment',
          amount: 100,
          items: [],
          note: 'Partial cash repayment',
          paymentMode: 'Cash',
          source: 'manual',
        },
      ],
    },
    {
      id: 'cust-c',
      name: 'C',
      createdAt: yesterday,
      phone: '99220-88712',
      address: '22 Gandhi Chowk',
      upiId: 'customerc@paytm',
      balance: 0,
      updatedAt: yesterday,
      entries: [
        {
          id: 'ue-5',
          date: yesterday,
          type: 'credit',
          amount: 150,
          items: [],
          note: 'Groceries on credit',
          source: 'manual',
        },
        {
          id: 'ue-6',
          date: earlier1,
          type: 'payment',
          amount: 150,
          items: [],
          note: 'Settled in full via UPI QR',
          paymentMode: 'UPI QR',
          qrReference: 'UPI-433109821',
          source: 'manual',
        },
      ],
    },
  ];

  const cashTransactions: CashTransaction[] = [
    {
      id: 'cash-1',
      date: earlier1,
      type: 'sale',
      amount: 330,
      items: [
        {
          inventoryId: 'inv-atta',
          name: 'Atta (Wheat Flour)',
          quantity: 5,
          unit: 'kg',
          unitPrice: 42,
          lineTotal: 210,
          matched: true,
        },
        {
          inventoryId: 'inv-milk',
          name: 'Milk (Doodh)',
          quantity: 2,
          unit: 'L',
          unitPrice: 60,
          lineTotal: 120,
          matched: true,
        },
      ],
      note: 'Morning counter sale: 5 kg Atta, 2 L Milk',
      paymentMethod: 'Cash',
      source: 'manual',
    },
    {
      id: 'cash-2',
      date: earlier2,
      type: 'udhar_payment',
      amount: 150,
      customerName: 'C',
      items: [],
      note: 'Udhar settlement from C',
      paymentMethod: 'UPI',
      source: 'manual',
    },
    {
      id: 'cash-3',
      date: yesterday,
      type: 'sale',
      amount: 185,
      items: [
        {
          inventoryId: 'inv-biscuits',
          name: 'Biscuits',
          quantity: 5,
          unit: 'pkt',
          unitPrice: 10,
          lineTotal: 50,
          matched: true,
        },
        {
          inventoryId: 'inv-rice',
          name: 'Rice (Chawal)',
          quantity: 2,
          unit: 'kg',
          unitPrice: 65,
          lineTotal: 130,
          matched: true,
        },
      ],
      note: 'Evening counter sale: 5 pkt Biscuits, 2 kg Rice',
      paymentMethod: 'Cash',
      source: 'manual',
    },
  ];

  const commandLogs: CommandLog[] = [
    {
      id: 'log-seed-1',
      timestamp: earlier1,
      rawText: 'System initialized with starter Kirana inventory and Udhar Khata',
      cleanedText: 'Starter ledger ready',
      intent: 'cash_sale',
      parserUsed: 'local',
      success: true,
      reply: 'DukaanDhwani ready. Say "DukaanDhwani" or "XYZ" followed by a command.',
      summary: 'Loaded 8 stock items and 4 customer accounts',
    },
  ];

  return {
    shopName: 'DukaanDhwani Kirana & General Store',
    defaultWakeWord: DEFAULT_WAKE_WORD,
    inventory,
    udharCustomers,
    cashTransactions,
    commandLogs,
  };
}

function loadState(): LedgerState {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(DATA_FILE)) {
      const seed = getInitialSeedState();
      fs.writeFileSync(DATA_FILE, JSON.stringify(seed, null, 2), 'utf-8');
      return seed;
    }
    const raw = fs.readFileSync(DATA_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as LedgerState;
    parsed.udharCustomers = (parsed.udharCustomers ?? []).map((c) => ({
      ...c,
      createdAt: c.createdAt || c.updatedAt || new Date().toISOString(),
    }));
    return parsed;
  } catch {
    return getInitialSeedState();
  }
}

function saveState(state: LedgerState): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${DATA_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DATA_FILE);
}

let ledgerState: LedgerState = loadState();

async function parseWithGemini(
  rawText: string,
  inventory: InventoryItem[],
  knownCustomerNames: string[],
  wakeWords: string[]
): Promise<ParsedCommandResult> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_KEY_NOT_SET');
  }

  const { cleaned } = stripWakeWord(rawText, wakeWords);
  const textToParse = cleaned || rawText;

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const itemNames = inventory.map((i) => `${i.name} (${i.unit} @ ₹${i.unitPrice})`).join(', ');
  const customers = knownCustomerNames.join(', ');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Parse this shopkeeper voice command (English, Hindi, or Hinglish) into structured bookkeeping JSON.
Known inventory items: ${itemNames}
Known Udhar customers: ${customers}
Spoken command: "${textToParse}"`,
    config: {
      systemInstruction: DUKAAN_DHWANI_SYSTEM_INSTRUCTION,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          intent: {
            type: Type.STRING,
            description:
              'One of: cash_sale, udhar_credit, udhar_payment, customer_onboard, stock_add, query_balance, query_stock, unknown',
          },
          customerName: {
            type: Type.STRING,
            description: 'Customer name if applicable, empty string if none',
          },
          customerPhone: {
            type: Type.STRING,
            description: '10-digit mobile number if stated, empty string if none',
          },
          customerAddress: {
            type: Type.STRING,
            description: 'Customer address if stated, empty string if none',
          },
          explicitAmount: {
            type: Type.NUMBER,
            description: 'Explicit rupee amount stated by user, or 0 if not stated',
          },
          items: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                quantity: { type: Type.NUMBER },
                unit: { type: Type.STRING },
              },
              required: ['name', 'quantity'],
            },
          },
        },
        required: ['intent', 'items'],
      },
    },
  });

  const parsedJson = JSON.parse((response.text ?? '{}').trim()) as {
    intent?: string;
    customerName?: string;
    customerPhone?: string;
    customerAddress?: string;
    explicitAmount?: number;
    items?: Array<{ name: string; quantity: number; unit?: string }>;
  };

  const allowedIntents = new Set([
    'cash_sale',
    'udhar_credit',
    'udhar_payment',
    'customer_onboard',
    'stock_add',
    'query_balance',
    'query_stock',
    'unknown',
  ]);

  const intent = (
    parsedJson.intent && allowedIntents.has(parsedJson.intent) ? parsedJson.intent : 'unknown'
  ) as ParsedCommandResult['intent'];

  return {
    intent,
    customerName: parsedJson.customerName?.trim() || undefined,
    customerPhone: parsedJson.customerPhone?.trim() || undefined,
    customerAddress: parsedJson.customerAddress?.trim() || undefined,
    explicitAmount:
      parsedJson.explicitAmount && parsedJson.explicitAmount > 0
        ? parsedJson.explicitAmount
        : undefined,
    items: Array.isArray(parsedJson.items)
      ? parsedJson.items.filter((it) => it.name && Number(it.quantity) > 0)
      : [],
    note: textToParse,
    parserUsed: 'gemini',
    confidence: 0.95,
  };
}

function resolveLineItems(
  parsedItems: Array<{ name: string; quantity: number; unit?: string }>,
  inventory: InventoryItem[]
): ParsedLineItem[] {
  return parsedItems.map((pi) => {
    const inv = findMatchingInventoryItem(pi.name, inventory);
    if (inv) {
      const qty = Math.max(0, Number(pi.quantity));
      return {
        inventoryId: inv.id,
        name: inv.name,
        quantity: qty,
        unit: pi.unit || inv.unit,
        unitPrice: inv.unitPrice,
        lineTotal: Math.round(qty * inv.unitPrice * 100) / 100,
        matched: true,
      };
    }
    return {
      name: pi.name,
      quantity: Math.max(0, Number(pi.quantity)),
      unit: pi.unit || 'pcs',
      unitPrice: 0,
      lineTotal: 0,
      matched: false,
    };
  });
}

function deductInventoryItems(lineItems: ParsedLineItem[], state: LedgerState): string[] {
  const warnings: string[] = [];
  const now = new Date().toISOString();

  for (const li of lineItems) {
    if (!li.inventoryId) continue;
    const inv = state.inventory.find((i) => i.id === li.inventoryId);
    if (!inv) continue;

    if (inv.quantity < li.quantity) {
      warnings.push(
        `${inv.name} had ${inv.quantity} ${inv.unit} (adjusted to 0 after deducting ${li.quantity} ${li.unit})`
      );
      inv.quantity = 0;
    } else {
      inv.quantity = Math.round((inv.quantity - li.quantity) * 100) / 100;
    }
    inv.updatedAt = now;
  }

  return warnings;
}

function findOrCreateCustomer(
  name: string,
  state: LedgerState,
  details?: { phone?: string; address?: string }
): { customer: UdharCustomer; isNew: boolean } {
  const norm = name.trim().toLowerCase();
  const existing = state.udharCustomers.find((c) => c.name.trim().toLowerCase() === norm);
  if (existing) {
    if (details?.phone && !existing.phone) existing.phone = details.phone;
    if (details?.address && !existing.address) existing.address = details.address;
    return { customer: existing, isNew: false };
  }

  const now = new Date().toISOString();
  const created: UdharCustomer = {
    id: `cust-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: name.trim(),
    createdAt: now,
    phone: details?.phone,
    address: details?.address,
    balance: 0,
    updatedAt: now,
    entries: [],
  };
  state.udharCustomers.unshift(created);
  return { customer: created, isNew: true };
}

function executeParsedCommand(
  parsed: ParsedCommandResult,
  rawText: string,
  state: LedgerState
): CommandLog {
  const now = new Date().toISOString();
  const lineItems = resolveLineItems(parsed.items, state.inventory);
  const itemsTotal = lineItems.reduce((sum, li) => sum + li.lineTotal, 0);

  let success = true;
  let reply = 'Done.';
  let summary = '';

  if (parsed.intent === 'cash_sale') {
    const amount = parsed.explicitAmount && parsed.explicitAmount > 0 ? parsed.explicitAmount : itemsTotal;
    if (amount <= 0 && lineItems.length === 0) {
      success = false;
      reply = 'Could not detect sold items or amount. Try: "5 kg atta bech diya".';
      summary = 'No items or amount detected';
    } else {
      const warnings = deductInventoryItems(lineItems, state);
      const itemDesc = lineItems.map((i) => `${i.quantity} ${i.unit} ${i.name}`).join(', ');
      const tx: CashTransaction = {
        id: `cash-${Date.now()}`,
        date: now,
        type: 'sale',
        amount: Math.round(amount * 100) / 100,
        items: lineItems,
        note: itemDesc ? `Cash sale: ${itemDesc}` : parsed.note,
        paymentMethod: 'Cash',
        source: 'voice',
      };
      state.cashTransactions.unshift(tx);
      reply = itemDesc
        ? `Done. Recorded ₹${tx.amount} cash sale for ${itemDesc}.`
        : `Done. Recorded ₹${tx.amount} cash sale.`;
      if (warnings.length > 0) {
        reply += ` Note: ${warnings[0]}.`;
      }
      summary = `Cash Khata +₹${tx.amount}${itemDesc ? ` · Stock deducted (${itemDesc})` : ''}`;
    }
  } else if (parsed.intent === 'customer_onboard') {
    if (!parsed.customerName) {
      success = false;
      reply =
        'Specify customer name, mobile, and address. Example: "Priya, 9876543210, address 14 MG Road, 350 ka udhar".';
      summary = 'Missing customer name for onboarding';
    } else {
      const { customer, isNew } = findOrCreateCustomer(parsed.customerName, state, {
        phone: parsed.customerPhone,
        address: parsed.customerAddress,
      });
      const detailsParts = [customer.phone, customer.address].filter(Boolean).join(', ');
      reply = `Done. ${isNew ? 'Onboarded new customer' : 'Updated profile for'} ${customer.name}${
        detailsParts ? ` (${detailsParts})` : ''
      }.`;
      summary = `${isNew ? 'New profile' : 'Profile updated'}: ${customer.name}${
        detailsParts ? ` · ${detailsParts}` : ''
      }`;
    }
  } else if (parsed.intent === 'udhar_credit') {
    const customerName = parsed.customerName || 'Walk-in Customer';
    const amount = parsed.explicitAmount && parsed.explicitAmount > 0 ? parsed.explicitAmount : itemsTotal;
    if (amount <= 0) {
      success = false;
      reply = 'Please mention an amount or inventory items for Udhar. Example: "Sharma ji ko 200 ka udhari".';
      summary = 'Missing udhar amount';
    } else {
      const warnings = deductInventoryItems(lineItems, state);
      const { customer, isNew } = findOrCreateCustomer(customerName, state, {
        phone: parsed.customerPhone,
        address: parsed.customerAddress,
      });
      const roundedAmt = Math.round(amount * 100) / 100;
      customer.balance = Math.round((customer.balance + roundedAmt) * 100) / 100;
      customer.updatedAt = now;
      customer.entries.unshift({
        id: `ue-${Date.now()}`,
        date: now,
        type: 'credit',
        amount: roundedAmt,
        items: lineItems,
        note: parsed.note,
        source: 'voice',
      });

      const itemDesc = lineItems.map((i) => `${i.quantity} ${i.unit} ${i.name}`).join(', ');
      const profileTag =
        isNew && (customer.phone || customer.address)
          ? `Onboarded ${customer.name} (${[customer.phone, customer.address]
              .filter(Boolean)
              .join(', ')}) and added`
          : `Added`;
      const valueNote =
        parsed.explicitAmount && itemsTotal > 0 && Math.abs(itemsTotal - roundedAmt) > 0.01
          ? ` (catalog value ₹${itemsTotal})`
          : '';
      reply = itemDesc
        ? `Done. ${profileTag} ₹${roundedAmt} udhar${
            isNew && (customer.phone || customer.address) ? '' : ` to ${customer.name}`
          } and deducted ${itemDesc}${valueNote}. New balance is ₹${customer.balance}.`
        : `Done. ${profileTag} ₹${roundedAmt} udhar${
            isNew && (customer.phone || customer.address) ? '' : ` to ${customer.name}`
          }. New balance is ₹${customer.balance}.`;
      if (warnings.length > 0) {
        reply += ` Note: ${warnings[0]}.`;
      }
      summary = `${isNew ? 'Onboarded ' : ''}${customer.name} Udhar +₹${roundedAmt} (Bal: ₹${
        customer.balance
      })${itemDesc ? ` · Stock -(${itemDesc})` : ''}`;
    }
  } else if (parsed.intent === 'udhar_payment') {
    const customerName = parsed.customerName;
    const amount = parsed.explicitAmount || itemsTotal;
    if (!customerName || !amount || amount <= 0) {
      success = false;
      reply = 'Specify customer and amount. Example: "Sharma ji ne 100 jama kiye".';
      summary = 'Missing customer or payment amount';
    } else {
      const { customer } = findOrCreateCustomer(customerName, state, {
        phone: parsed.customerPhone,
        address: parsed.customerAddress,
      });
      const roundedAmt = Math.round(amount * 100) / 100;
      customer.balance = Math.max(0, Math.round((customer.balance - roundedAmt) * 100) / 100);
      customer.updatedAt = now;
      customer.entries.unshift({
        id: `ue-${Date.now()}`,
        date: now,
        type: 'payment',
        amount: roundedAmt,
        items: [],
        note: parsed.note,
        source: 'voice',
      });

      state.cashTransactions.unshift({
        id: `cash-${Date.now()}`,
        date: now,
        type: 'udhar_payment',
        amount: roundedAmt,
        customerName: customer.name,
        items: [],
        note: `Udhar payment from ${customer.name}`,
        paymentMethod: 'Cash',
        source: 'voice',
      });

      reply = `Done. Recorded ₹${roundedAmt} payment from ${customer.name}. Remaining udhar is ₹${customer.balance}.`;
      summary = `${customer.name} Jama ₹${roundedAmt} · Cash Khata +₹${roundedAmt}`;
    }
  } else if (parsed.intent === 'stock_add') {
    if (lineItems.length === 0) {
      success = false;
      reply = 'Specify item and quantity to restock. Example: "10 kg atta stock add karo".';
      summary = 'No stock items detected';
    } else {
      const addedDescriptions: string[] = [];
      for (const li of lineItems) {
        if (li.inventoryId) {
          const inv = state.inventory.find((i) => i.id === li.inventoryId);
          if (inv) {
            inv.quantity = Math.round((inv.quantity + li.quantity) * 100) / 100;
            inv.updatedAt = now;
            addedDescriptions.push(`${li.quantity} ${inv.unit} ${inv.name} (Total: ${inv.quantity})`);
          }
        } else {
          const newInv: InventoryItem = {
            id: `inv-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            name: li.name,
            aliases: [li.name.toLowerCase()],
            quantity: li.quantity,
            unit: (li.unit as UnitType) || 'pcs',
            unitPrice: 50,
            lowStockThreshold: 5,
            updatedAt: now,
          };
          state.inventory.push(newInv);
          addedDescriptions.push(`${li.quantity} ${newInv.unit} ${newInv.name} (New item)`);
        }
      }
      reply = `Done. Updated inventory: ${addedDescriptions.join(', ')}.`;
      summary = `Stock added: ${addedDescriptions.join(', ')}`;
    }
  } else if (parsed.intent === 'query_balance') {
    if (parsed.customerName) {
      const customer = state.udharCustomers.find(
        (c) => c.name.toLowerCase() === parsed.customerName?.toLowerCase()
      );
      if (customer) {
        reply = `${customer.name} has a pending udhar balance of ₹${customer.balance}.`;
        summary = `${customer.name} balance: ₹${customer.balance}`;
      } else {
        reply = `No udhar record found for ${parsed.customerName}. Balance is ₹0.`;
        summary = `${parsed.customerName} not in Udhar Khata`;
      }
    } else {
      const totalUdhar = state.udharCustomers.reduce((s, c) => s + c.balance, 0);
      reply = `Total pending udhar across all customers is ₹${totalUdhar}.`;
      summary = `Total udhar receivable: ₹${totalUdhar}`;
    }
  } else if (parsed.intent === 'query_stock') {
    if (lineItems.length > 0 && lineItems[0].inventoryId) {
      const inv = state.inventory.find((i) => i.id === lineItems[0].inventoryId);
      if (inv) {
        reply = `${inv.name} stock is ${inv.quantity} ${inv.unit} at ₹${inv.unitPrice}/${inv.unit}.`;
        summary = `${inv.name}: ${inv.quantity} ${inv.unit}`;
      }
    } else {
      const lowItems = state.inventory.filter((i) => i.quantity <= i.lowStockThreshold);
      reply =
        lowItems.length > 0
          ? `${lowItems.length} item(s) are low on stock: ${lowItems
              .map((i) => `${i.name} (${i.quantity} ${i.unit})`)
              .join(', ')}.`
          : `All ${state.inventory.length} inventory items are well stocked.`;
      summary = `Checked ${state.inventory.length} stock items`;
    }
  } else {
    success = false;
    reply =
      'Sorry, I could not understand that command. Try: "5 kg atta bech diya" or "Sharma ji ko 200 ka udhari, 2 kg atta aur 2 kg chawal".';
    summary = 'Unrecognized command format';
  }

  const log: CommandLog = {
    id: `cmd-${Date.now()}`,
    timestamp: now,
    rawText,
    cleanedText: parsed.note,
    intent: parsed.intent,
    parserUsed: parsed.parserUsed,
    success,
    reply,
    summary,
  };

  if (success) {
    state.commandLogs.unshift(log);
    if (state.commandLogs.length > 50) {
      state.commandLogs = state.commandLogs.slice(0, 50);
    }
    saveState(state);
  }

  return log;
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      aiConfigured: isGeminiConfigured(),
      defaultWakeWord: DEFAULT_WAKE_WORD,
      port: PORT,
    });
  });

  app.get('/api/state', (_req: Request, res: Response) => {
    res.json({
      state: ledgerState,
      config: {
        aiConfigured: isGeminiConfigured(),
        defaultWakeWord: DEFAULT_WAKE_WORD,
        port: PORT,
      },
    });
  });

  app.post('/api/command', async (req: Request, res: Response) => {
    const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    const useAi = Boolean(req.body?.useAi);
    const wakeWords = Array.isArray(req.body?.wakeWords)
      ? req.body.wakeWords.filter((w: unknown): w is string => typeof w === 'string')
      : [DEFAULT_WAKE_WORD, 'XYZ'];

    if (!rawText) {
      res.status(400).json({ error: 'Command text is required.' });
      return;
    }

    const knownCustomerNames = ledgerState.udharCustomers.map((c) => c.name);
    let parsed: ParsedCommandResult | null = null;
    let aiNotice: string | undefined;

    if (useAi) {
      if (!isGeminiConfigured()) {
        aiNotice = 'Key Not Set — executed using local English/Hindi/Hinglish rules.';
      } else {
        try {
          parsed = await parseWithGemini(
            rawText,
            ledgerState.inventory,
            knownCustomerNames,
            wakeWords
          );
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Gemini request failed';
          aiNotice = `AI parser unavailable (${msg}) — fell back to local parser.`;
        }
      }
    }

    if (!parsed) {
      parsed = parseCommandLocally(rawText, ledgerState.inventory, knownCustomerNames, wakeWords);
    }

    const log = executeParsedCommand(parsed, rawText, ledgerState);

    res.json({
      log,
      parsed,
      aiNotice,
      state: ledgerState,
    });
  });

  // Manual Udhar entry (credit or payment) with optional digital bill attachment & QR reference
  app.post('/api/udhar/entry', (req: Request, res: Response) => {
    const customerName =
      typeof req.body?.customerName === 'string' ? req.body.customerName.trim() : '';
    const type = req.body?.type === 'payment' ? 'payment' : 'credit';
    const explicitAmount = Number(req.body?.amount);
    const note = typeof req.body?.note === 'string' ? req.body.note.trim() : '';
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    const paymentMode =
      req.body?.paymentMode === 'UPI QR' || req.body?.paymentMode === 'Bank'
        ? req.body.paymentMode
        : 'Cash';
    const qrReference =
      typeof req.body?.qrReference === 'string' ? req.body.qrReference.trim().slice(0, 80) : undefined;

    let validatedAttachment: BillAttachment | undefined;
    if (req.body?.billAttachment && typeof req.body.billAttachment === 'object') {
      const att = req.body.billAttachment as Partial<BillAttachment>;
      if (
        typeof att.dataUrl === 'string' &&
        /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(att.dataUrl) &&
        att.dataUrl.length <= 2_500_000
      ) {
        validatedAttachment = {
          fileName: (typeof att.fileName === 'string' ? att.fileName : 'bill.jpg').slice(0, 120),
          mimeType: typeof att.mimeType === 'string' ? att.mimeType : 'image/jpeg',
          dataUrl: att.dataUrl,
          uploadedAt: new Date().toISOString(),
        };
      }
    }

    if (!customerName) {
      res.status(400).json({ error: 'Customer name is required.' });
      return;
    }

    const lineItems = resolveLineItems(rawItems, ledgerState.inventory);
    const itemsTotal = lineItems.reduce((sum, i) => sum + i.lineTotal, 0);
    const amount = Number.isFinite(explicitAmount) && explicitAmount > 0 ? explicitAmount : itemsTotal;

    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Valid positive amount is required.' });
      return;
    }

    const now = new Date().toISOString();
    const { customer } = findOrCreateCustomer(customerName, ledgerState);
    const roundedAmt = Math.round(amount * 100) / 100;

    if (type === 'credit') {
      deductInventoryItems(lineItems, ledgerState);
      customer.balance = Math.round((customer.balance + roundedAmt) * 100) / 100;
    } else {
      customer.balance = Math.max(0, Math.round((customer.balance - roundedAmt) * 100) / 100);
      ledgerState.cashTransactions.unshift({
        id: `cash-${Date.now()}`,
        date: now,
        type: 'udhar_payment',
        amount: roundedAmt,
        customerName: customer.name,
        items: [],
        note: note || `Udhar payment from ${customer.name}${qrReference ? ` (${qrReference})` : ''}`,
        paymentMethod: paymentMode === 'UPI QR' ? 'UPI' : 'Cash',
        source: 'manual',
      });
    }

    customer.updatedAt = now;
    customer.entries.unshift({
      id: `ue-${Date.now()}`,
      date: now,
      type,
      amount: roundedAmt,
      items: lineItems,
      note: note || (type === 'credit' ? 'Manual udhar entry' : `Payment received (${paymentMode})`),
      source: 'manual',
      paymentMode: type === 'payment' ? paymentMode : undefined,
      qrReference,
      billAttachment: validatedAttachment,
    });

    saveState(ledgerState);
    res.json({ customer, state: ledgerState });
  });

  // Add new Udhar customer with full profile
  app.post('/api/udhar/customer', (req: Request, res: Response) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : undefined;
    const address = typeof req.body?.address === 'string' ? req.body.address.trim() : undefined;
    const upiId = typeof req.body?.upiId === 'string' ? req.body.upiId.trim() : undefined;
    if (!name) {
      res.status(400).json({ error: 'Customer name is required.' });
      return;
    }
    const { customer } = findOrCreateCustomer(name, ledgerState);
    if (phone !== undefined) customer.phone = phone || undefined;
    if (address !== undefined) customer.address = address || undefined;
    if (upiId !== undefined) customer.upiId = upiId || undefined;
    saveState(ledgerState);
    res.json({ customer, state: ledgerState });
  });

  // Update existing customer profile
  app.patch('/api/udhar/customer/:id', (req: Request, res: Response) => {
    const customer = ledgerState.udharCustomers.find((c) => c.id === req.params.id);
    if (!customer) {
      res.status(404).json({ error: 'Customer not found.' });
      return;
    }
    if (typeof req.body?.name === 'string' && req.body.name.trim()) {
      customer.name = req.body.name.trim();
    }
    if (typeof req.body?.phone === 'string') {
      customer.phone = req.body.phone.trim() || undefined;
    }
    if (typeof req.body?.address === 'string') {
      customer.address = req.body.address.trim() || undefined;
    }
    if (typeof req.body?.upiId === 'string') {
      customer.upiId = req.body.upiId.trim() || undefined;
    }
    customer.updatedAt = new Date().toISOString();
    saveState(ledgerState);
    res.json({ customer, state: ledgerState });
  });

  // Attach digital bill / photo to an existing Udhar entry
  app.post('/api/udhar/entry/:customerId/:entryId/attachment', (req: Request, res: Response) => {
    const customer = ledgerState.udharCustomers.find((c) => c.id === req.params.customerId);
    if (!customer) {
      res.status(404).json({ error: 'Customer not found.' });
      return;
    }
    const entry = customer.entries.find((e) => e.id === req.params.entryId);
    if (!entry) {
      res.status(404).json({ error: 'Ledger entry not found.' });
      return;
    }
    const att = req.body?.billAttachment as Partial<BillAttachment> | undefined;
    if (
      !att ||
      typeof att.dataUrl !== 'string' ||
      !/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(att.dataUrl) ||
      att.dataUrl.length > 2_500_000
    ) {
      res.status(400).json({ error: 'Valid PNG/JPG/WEBP bill image under 2MB is required.' });
      return;
    }
    entry.billAttachment = {
      fileName: (typeof att.fileName === 'string' ? att.fileName : 'bill.jpg').slice(0, 120),
      mimeType: typeof att.mimeType === 'string' ? att.mimeType : 'image/jpeg',
      dataUrl: att.dataUrl,
      uploadedAt: new Date().toISOString(),
    };
    customer.updatedAt = new Date().toISOString();
    saveState(ledgerState);
    res.json({ customer, state: ledgerState });
  });

  // Manual Cash Sale / Payment
  app.post('/api/cash', (req: Request, res: Response) => {
    const type =
      req.body?.type === 'expense'
        ? 'expense'
        : req.body?.type === 'udhar_payment'
          ? 'udhar_payment'
          : 'sale';
    const paymentMethod =
      req.body?.paymentMethod === 'UPI' || req.body?.paymentMethod === 'Card'
        ? req.body.paymentMethod
        : 'Cash';
    const explicitAmount = Number(req.body?.amount);
    const note = typeof req.body?.note === 'string' ? req.body.note.trim() : '';
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];

    const lineItems = resolveLineItems(rawItems, ledgerState.inventory);
    const itemsTotal = lineItems.reduce((sum, i) => sum + i.lineTotal, 0);
    const amount = Number.isFinite(explicitAmount) && explicitAmount > 0 ? explicitAmount : itemsTotal;

    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Valid positive amount is required.' });
      return;
    }

    if (type === 'sale') {
      deductInventoryItems(lineItems, ledgerState);
    }

    const tx: CashTransaction = {
      id: `cash-${Date.now()}`,
      date: new Date().toISOString(),
      type,
      amount: Math.round(amount * 100) / 100,
      items: lineItems,
      note:
        note ||
        (lineItems.length > 0
          ? `Counter sale: ${lineItems.map((i) => `${i.quantity} ${i.unit} ${i.name}`).join(', ')}`
          : 'Counter cash entry'),
      paymentMethod,
      source: 'manual',
    };

    ledgerState.cashTransactions.unshift(tx);
    saveState(ledgerState);
    res.json({ transaction: tx, state: ledgerState });
  });

  // Add new inventory item
  app.post('/api/inventory', (req: Request, res: Response) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const quantity = Number(req.body?.quantity);
    const unitPrice = Number(req.body?.unitPrice);
    const unit = (typeof req.body?.unit === 'string' ? req.body.unit : 'kg') as UnitType;
    const lowStockThreshold = Number(req.body?.lowStockThreshold ?? 10);
    const aliasesInput = typeof req.body?.aliases === 'string' ? req.body.aliases : '';

    if (!name || !Number.isFinite(quantity) || quantity < 0 || !Number.isFinite(unitPrice) || unitPrice <= 0) {
      res.status(400).json({ error: 'Valid item name, non-negative quantity, and positive price are required.' });
      return;
    }

    const aliases = Array.from(
      new Set([
        name.toLowerCase(),
        ...aliasesInput
          .split(',')
          .map((a: string) => a.trim().toLowerCase())
          .filter(Boolean),
      ])
    );

    const item: InventoryItem = {
      id: `inv-${Date.now()}`,
      name,
      aliases,
      quantity: Math.round(quantity * 100) / 100,
      unit,
      unitPrice: Math.round(unitPrice * 100) / 100,
      lowStockThreshold: Number.isFinite(lowStockThreshold) ? lowStockThreshold : 10,
      updatedAt: new Date().toISOString(),
    };

    ledgerState.inventory.push(item);
    saveState(ledgerState);
    res.json({ item, state: ledgerState });
  });

  // Update inventory item (restock or price adjustment)
  app.patch('/api/inventory/:id', (req: Request, res: Response) => {
    const item = ledgerState.inventory.find((i) => i.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Inventory item not found.' });
      return;
    }

    if (req.body?.addQuantity !== undefined) {
      const addQty = Number(req.body.addQuantity);
      if (Number.isFinite(addQty)) {
        item.quantity = Math.max(0, Math.round((item.quantity + addQty) * 100) / 100);
      }
    }
    if (req.body?.quantity !== undefined) {
      const qty = Number(req.body.quantity);
      if (Number.isFinite(qty) && qty >= 0) {
        item.quantity = Math.round(qty * 100) / 100;
      }
    }
    if (req.body?.unitPrice !== undefined) {
      const price = Number(req.body.unitPrice);
      if (Number.isFinite(price) && price > 0) {
        item.unitPrice = Math.round(price * 100) / 100;
      }
    }

    item.updatedAt = new Date().toISOString();
    saveState(ledgerState);
    res.json({ item, state: ledgerState });
  });

  // Reset demo data
  app.post('/api/reset', (_req: Request, res: Response) => {
    ledgerState = getInitialSeedState();
    saveState(ledgerState);
    res.json({ state: ledgerState });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DukaanDhwani listening on http://0.0.0.0:${PORT}`);
    console.log(
      `Parser mode: ${isGeminiConfigured() ? 'Local + Gemini AI ready' : 'Local multilingual parser (GEMINI_API_KEY not set)'}`
    );
  });
}

createApp();
