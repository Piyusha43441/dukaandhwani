export type UnitType = 'kg' | 'g' | 'L' | 'ml' | 'pkt' | 'pcs';

export interface InventoryItem {
  id: string;
  name: string;
  aliases: string[];
  quantity: number;
  unit: UnitType;
  unitPrice: number;
  lowStockThreshold: number;
  updatedAt: string;
}

export interface ParsedLineItem {
  inventoryId?: string;
  name: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  lineTotal: number;
  matched: boolean;
}

export interface BillAttachment {
  fileName: string;
  mimeType: string;
  dataUrl: string;
  uploadedAt: string;
}

export interface UdharEntry {
  id: string;
  date: string;
  type: 'credit' | 'payment';
  amount: number;
  items: ParsedLineItem[];
  note: string;
  source: 'voice' | 'manual';
  paymentMode?: 'Cash' | 'UPI QR' | 'Bank';
  qrReference?: string;
  billAttachment?: BillAttachment;
}

export interface UdharCustomer {
  id: string;
  name: string;
  createdAt: string;
  phone?: string;
  address?: string;
  upiId?: string;
  balance: number;
  updatedAt: string;
  entries: UdharEntry[];
}

export interface CashTransaction {
  id: string;
  date: string;
  type: 'sale' | 'udhar_payment' | 'expense';
  amount: number;
  customerName?: string;
  items: ParsedLineItem[];
  note: string;
  paymentMethod: 'Cash' | 'UPI' | 'Card';
  source: 'voice' | 'manual';
}

export interface CommandLog {
  id: string;
  timestamp: string;
  rawText: string;
  cleanedText: string;
  intent: CommandIntent;
  parserUsed: 'local' | 'gemini';
  success: boolean;
  reply: string;
  summary: string;
}

export type CommandIntent =
  | 'cash_sale'
  | 'udhar_credit'
  | 'udhar_payment'
  | 'customer_onboard'
  | 'stock_add'
  | 'query_balance'
  | 'query_stock'
  | 'unknown';

export interface ParsedCommandResult {
  intent: CommandIntent;
  customerName?: string;
  customerPhone?: string;
  customerAddress?: string;
  explicitAmount?: number;
  items: Array<{
    name: string;
    quantity: number;
    unit?: string;
  }>;
  note: string;
  parserUsed: 'local' | 'gemini';
  confidence: number;
}

export interface LedgerState {
  shopName: string;
  defaultWakeWord: string;
  inventory: InventoryItem[];
  udharCustomers: UdharCustomer[];
  cashTransactions: CashTransaction[];
  commandLogs: CommandLog[];
}

export interface ServerConfigInfo {
  aiConfigured: boolean;
  defaultWakeWord: string;
  port: number;
}
