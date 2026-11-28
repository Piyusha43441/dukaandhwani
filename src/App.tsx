import { useCallback, useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { VoiceCommandDock } from './components/VoiceCommandDock';
import { OverviewModule } from './components/OverviewModule';
import { UdharKhataModule } from './components/UdharKhataModule';
import { CashKhataModule } from './components/CashKhataModule';
import { InventoryModule } from './components/InventoryModule';
import { QuickEntryModal } from './components/QuickEntryModal';
import type {
  CommandLog,
  LedgerState,
  ServerConfigInfo,
  UnitType,
} from './shared/types';
import { playChime, speakReply } from './utils/speech';

type ActiveTab = 'overview' | 'udhar' | 'cash' | 'inventory';

export default function App() {
  const [ledger, setLedger] = useState<LedgerState | null>(null);
  const [config, setConfig] = useState<ServerConfigInfo>({
    aiConfigured: false,
    defaultWakeWord: 'DukaanDhwani',
    port: 3000,
  });
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isExecuting, setIsExecuting] = useState(false);
  const [voiceReplyEnabled, setVoiceReplyEnabled] = useState(true);
  const [lastResult, setLastResult] = useState<{
    log: CommandLog;
    aiNotice?: string;
  } | null>(null);
  const [isQuickEntryOpen, setIsQuickEntryOpen] = useState(false);

  const loadState = useCallback(async () => {
    try {
      const res = await fetch('/api/state');
      if (!res.ok) throw new Error('Unable to load shopkeeper ledger');
      const data = (await res.json()) as {
        state: LedgerState;
        config: ServerConfigInfo;
      };
      setLedger(data.state);
      setConfig(data.config);
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to connect to DukaanDhwani server');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const handleExecuteCommand = async (
    text: string,
    options: { useAi: boolean; wakeWords: string[] }
  ) => {
    setIsExecuting(true);
    try {
      const res = await fetch('/api/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          useAi: options.useAi,
          wakeWords: options.wakeWords,
        }),
      });
      const data = (await res.json()) as {
        log: CommandLog;
        aiNotice?: string;
        state: LedgerState;
      };
      if (data.state) setLedger(data.state);
      if (data.log) {
        setLastResult({ log: data.log, aiNotice: data.aiNotice });
        playChime(data.log.success ? 'done' : 'error');
        if (voiceReplyEnabled) {
          speakReply(data.log.reply, 'en-IN');
        }
      }
    } catch {
      setErrorMsg('Command execution failed. Please check server status.');
    } finally {
      setIsExecuting(false);
    }
  };

  const handleAddUdharEntry = async (payload: {
    customerName: string;
    type: 'credit' | 'payment';
    amount: number;
    note: string;
    items: Array<{ name: string; quantity: number; unit?: string }>;
    paymentMode?: 'Cash' | 'UPI QR' | 'Bank';
    qrReference?: string;
    billAttachment?: import('./shared/types').BillAttachment;
  }) => {
    const res = await fetch('/api/udhar/entry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { state?: LedgerState };
    if (data.state) setLedger(data.state);
  };

  const handleAddCustomer = async (payload: {
    name: string;
    phone?: string;
    address?: string;
    upiId?: string;
  }) => {
    const res = await fetch('/api/udhar/customer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { state?: LedgerState };
    if (data.state) setLedger(data.state);
  };

  const handleUpdateCustomer = async (
    id: string,
    payload: { name?: string; phone?: string; address?: string; upiId?: string }
  ) => {
    const res = await fetch(`/api/udhar/customer/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { state?: LedgerState };
    if (data.state) setLedger(data.state);
  };

  const handleAttachBillToEntry = async (
    customerId: string,
    entryId: string,
    billAttachment: import('./shared/types').BillAttachment
  ) => {
    const res = await fetch(`/api/udhar/entry/${customerId}/${entryId}/attachment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ billAttachment }),
    });
    const data = (await res.json()) as { state?: LedgerState };
    if (data.state) setLedger(data.state);
  };

  const handleAddCashEntry = async (payload: {
    type: 'sale' | 'udhar_payment' | 'expense';
    amount: number;
    paymentMethod: 'Cash' | 'UPI' | 'Card';
    note: string;
    items: Array<{ name: string; quantity: number; unit?: string }>;
  }) => {
    const res = await fetch('/api/cash', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { state?: LedgerState };
    if (data.state) setLedger(data.state);
  };

  const handleAddInventoryItem = async (payload: {
    name: string;
    quantity: number;
    unit: UnitType;
    unitPrice: number;
    aliases: string;
  }) => {
    const res = await fetch('/api/inventory', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { state?: LedgerState };
    if (data.state) setLedger(data.state);
  };

  const handleUpdateInventoryItem = async (
    id: string,
    payload: { addQuantity?: number; quantity?: number; unitPrice?: number }
  ) => {
    const res = await fetch(`/api/inventory/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { state?: LedgerState };
    if (data.state) setLedger(data.state);
  };

  const handleResetDemo = async () => {
    const res = await fetch('/api/reset', { method: 'POST' });
    const data = (await res.json()) as { state?: LedgerState };
    if (data.state) {
      setLedger(data.state);
      setLastResult(null);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            DukaanDhwani
          </button>

          {/* Zone 2: 4 Clean Single-Line Nav Links */}
          <nav
            aria-label="Primary modules"
            className="flex items-center gap-6 overflow-x-auto text-sm font-medium"
          >
            {(
              [
                { id: 'overview', label: 'Overview' },
                { id: 'udhar', label: 'Udhar Khata' },
                { id: 'cash', label: 'Cash Khata' },
                { id: 'inventory', label: 'Inventory' },
              ] as const
            ).map((nav) => (
              <button
                key={nav.id}
                type="button"
                onClick={() => setActiveTab(nav.id)}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === nav.id
                    ? 'border-slate-900 text-slate-900 font-semibold'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {nav.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: 1 Primary CTA */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setIsQuickEntryOpen(true)}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              New Entry
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {isLoading ? (
          <div className="space-y-4">
            <div className="h-32 bg-white border border-slate-200 rounded-xl animate-pulse" />
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              {[0, 1, 2, 3].map((k) => (
                <div
                  key={k}
                  className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse"
                />
              ))}
            </div>
          </div>
        ) : errorMsg || !ledger ? (
          <div className="bg-white border border-rose-200 rounded-xl p-6 text-center space-y-3">
            <p className="text-sm font-medium text-rose-800">
              {errorMsg || 'Unable to initialize DukaanDhwani.'}
            </p>
            <button
              type="button"
              onClick={loadState}
              className="px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg cursor-pointer"
            >
              Retry Connection
            </button>
          </div>
        ) : (
          <>
            <VoiceCommandDock
              defaultWakeWord={config.defaultWakeWord}
              aiConfigured={config.aiConfigured}
              isExecuting={isExecuting}
              lastResult={lastResult}
              voiceReplyEnabled={voiceReplyEnabled}
              onToggleVoiceReply={() => setVoiceReplyEnabled((v) => !v)}
              onExecuteCommand={handleExecuteCommand}
              onReplaySpeech={(replyText, lang) => speakReply(replyText, lang)}
            />

            {activeTab === 'overview' && (
              <OverviewModule state={ledger} onNavigate={setActiveTab} />
            )}

            {activeTab === 'udhar' && (
              <UdharKhataModule
                customers={ledger.udharCustomers}
                inventory={ledger.inventory}
                onAddEntry={handleAddUdharEntry}
                onAddCustomer={handleAddCustomer}
                onUpdateCustomer={handleUpdateCustomer}
                onAttachBillToEntry={handleAttachBillToEntry}
              />
            )}

            {activeTab === 'cash' && (
              <CashKhataModule
                transactions={ledger.cashTransactions}
                inventory={ledger.inventory}
                onAddCashEntry={handleAddCashEntry}
              />
            )}

            {activeTab === 'inventory' && (
              <InventoryModule
                inventory={ledger.inventory}
                onAddItem={handleAddInventoryItem}
                onUpdateItem={handleUpdateInventoryItem}
              />
            )}
          </>
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 bg-white mt-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>
            DukaanDhwani · Local Voice-First Bookkeeping &amp; Inventory
          </span>
          <button
            type="button"
            onClick={handleResetDemo}
            className="inline-flex items-center gap-1.5 text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Starter Ledger</span>
          </button>
        </div>
      </footer>

      {ledger && (
        <QuickEntryModal
          isOpen={isQuickEntryOpen}
          onClose={() => setIsQuickEntryOpen(false)}
          customers={ledger.udharCustomers}
          inventory={ledger.inventory}
          onAddCashSale={handleAddCashEntry}
          onAddUdharEntry={handleAddUdharEntry}
        />
      )}
    </div>
  );
}
