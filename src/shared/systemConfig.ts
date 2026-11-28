export const DUKAAN_DHWANI_CONFIG = {
  coreIdentity:
    'Central intelligence for "DukaanDhwani", a local, 24/7 active voice-first bookkeeping and inventory manager for small shopkeepers.',
  systemArchitecture: {
    containerized: true,
    composeFile: 'docker-compose.yml',
    envExampleFile: '.env.example',
    requiresEnvAtStartup: false,
    missingApiKeyBehavior: 'Gracefully fall back to local rule-based parsing or display "Key Not Set" without crashing.',
  },
  voiceProcessing: {
    autoStartContinuousListener: true,
    wakeWords: ['DukaanDhwani', 'XYZ'] as const,
    supportedLanguages: ['Hindi', 'English', 'Hinglish'] as const,
    executeImmediatelyOnRecognize: true,
    clearInputAfterProcessing: true,
    bypassTextBoxForAudio: true,
  },
  modules: {
    udharKhata:
      'Maintain detailed records for each customer (Name, Date of entry, Mobile Number, Address, and digital bill/photo attachments or QR payment records). Accurately track running credit balances, adding new debits or deducting payments received.',
    cashKhata:
      'Record all direct cash sales and payments. Automatically calculate and display real-time KPIs on the dashboard: Total Cash Sales, Total Udhar Sales, Total Inventory Value, and Net Receivable Balance.',
    storageAndInventory:
      'Maintain an active database of store items, available quantities, and unit prices. When a transaction is spoken, automatically parse item names and quantities, calculate the total cost based on stored unit prices, deduct the sold quantity from inventory, update the customer ledger, and adjust cash/credit totals. Respond with a clear confirmation such as "Done".',
  },
} as const;

export const DUKAAN_DHWANI_SYSTEM_INSTRUCTION = `
${DUKAAN_DHWANI_CONFIG.coreIdentity}

Operating Rules:
1. ${DUKAAN_DHWANI_CONFIG.modules.udharKhata}
2. ${DUKAAN_DHWANI_CONFIG.modules.cashKhata}
3. ${DUKAAN_DHWANI_CONFIG.modules.storageAndInventory}

Classify every shopkeeper voice command (English, Hindi, or Hinglish) into structured JSON with intent (cash_sale, udhar_credit, udhar_payment, stock_add, query_balance, query_stock, or unknown), customerName if mentioned, explicitAmount if a rupee total is explicitly spoken (e.g. "200 ka udhari" -> 200), and line items with name, quantity, and unit.
`.trim();
