import React from 'react';
import { ArrowRight } from 'lucide-react';
import type { LedgerState } from '../shared/types';
import { formatINR, formatTimeShort } from '../utils/speech';

interface OverviewModuleProps {
  state: LedgerState;
  onNavigate: (tab: 'overview' | 'udhar' | 'cash' | 'inventory') => void;
}

export const OverviewModule: React.FC<OverviewModuleProps> = ({ state, onNavigate }) => {
  const totalCashSales = state.cashTransactions
    .filter((t) => t.type === 'sale')
    .reduce((sum, t) => sum + t.amount, 0);

  const totalUdharSales = state.udharCustomers.reduce(
    (sum, customer) =>
      sum +
      customer.entries
        .filter((e) => e.type === 'credit')
        .reduce((entrySum, e) => entrySum + e.amount, 0),
    0
  );

  const totalInventoryValue = state.inventory.reduce(
    (sum, item) => sum + item.quantity * item.unitPrice,
    0
  );

  const netReceivableBalance = state.udharCustomers.reduce((sum, c) => sum + c.balance, 0);
  const activeUdharCount = state.udharCustomers.filter((c) => c.balance > 0).length;
  const lowStockItems = state.inventory.filter((i) => i.quantity <= i.lowStockThreshold);

  return (
    <div className="space-y-6">
      {/* 4-column Real-Time KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-medium text-slate-500">Total Cash Sales</p>
            <p className="text-2xl font-semibold text-emerald-700 font-mono tabular-nums">
              {formatINR(totalCashSales)}
            </p>
          </div>
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{state.cashTransactions.filter((t) => t.type === 'sale').length} direct sales</span>
            <button
              type="button"
              onClick={() => onNavigate('cash')}
              className="inline-flex items-center gap-1 font-medium text-slate-800 hover:text-slate-950 cursor-pointer"
            >
              <span>Cash Khata</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-medium text-slate-500">Total Udhar Sales</p>
            <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {formatINR(totalUdharSales)}
            </p>
          </div>
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Cumulative credit issued</span>
            <button
              type="button"
              onClick={() => onNavigate('udhar')}
              className="inline-flex items-center gap-1 font-medium text-slate-800 hover:text-slate-950 cursor-pointer"
            >
              <span>Ledger</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-medium text-slate-500">Total Inventory Value</p>
            <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {formatINR(totalInventoryValue)}
            </p>
          </div>
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className={lowStockItems.length > 0 ? 'text-amber-700 font-medium' : ''}>
              {lowStockItems.length} low stock alert{lowStockItems.length === 1 ? '' : 's'}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="inline-flex items-center gap-1 font-medium text-slate-800 hover:text-slate-950 cursor-pointer"
            >
              <span>Stock</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-medium text-slate-500">Net Receivable Balance</p>
            <p className="text-2xl font-semibold text-rose-700 font-mono tabular-nums">
              {formatINR(netReceivableBalance)}
            </p>
          </div>
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{activeUdharCount} customer accounts due</span>
            <button
              type="button"
              onClick={() => onNavigate('udhar')}
              className="inline-flex items-center gap-1 font-medium text-slate-800 hover:text-slate-950 cursor-pointer"
            >
              <span>Collect</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Two-Column Split: Recent Voice & Ledger Activity + Low Stock / Top Udhar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <h2 className="text-base font-semibold text-slate-900">Recent Voice &amp; Automated Activity</h2>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {state.commandLogs.length} entries
            </span>
          </div>

          {state.commandLogs.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">
              No voice commands executed yet. Speak or type a command above to begin.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {state.commandLogs.slice(0, 7).map((log) => (
                <div key={log.id} className="py-3.5 flex items-start justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">“{log.rawText}”</p>
                    <p className="text-xs text-slate-600">{log.reply}</p>
                    <p className="text-xs text-slate-400">
                      <span>{log.summary}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{formatTimeShort(log.timestamp)}</span>
                    </p>
                  </div>
                  <span
                    className={`text-xs font-medium whitespace-nowrap shrink-0 ${
                      log.success ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {log.success ? 'Done' : 'Check'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-6">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-base font-semibold text-slate-900">Udhar Khata Snapshot</h2>
              <button
                type="button"
                onClick={() => onNavigate('udhar')}
                className="text-xs font-medium text-slate-700 hover:text-slate-950 cursor-pointer"
              >
                View all
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {state.udharCustomers.slice(0, 4).map((cust) => (
                <div key={cust.id} className="py-2.5 flex items-center justify-between text-sm">
                  <div>
                    <p className="font-medium text-slate-900">{cust.name}</p>
                    <p className="text-xs text-slate-500">
                      {cust.entries.length} ledger entr{cust.entries.length === 1 ? 'y' : 'ies'}
                    </p>
                  </div>
                  <span
                    className={`font-mono tabular-nums font-medium ${
                      cust.balance > 0 ? 'text-rose-700' : 'text-emerald-700'
                    }`}
                  >
                    {formatINR(cust.balance)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-base font-semibold text-slate-900">Stock Watchlist</h2>
              <button
                type="button"
                onClick={() => onNavigate('inventory')}
                className="text-xs font-medium text-slate-700 hover:text-slate-950 cursor-pointer"
              >
                Manage stock
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {state.inventory.slice(0, 4).map((item) => {
                const isLow = item.quantity <= item.lowStockThreshold;
                return (
                  <div key={item.id} className="py-2.5 flex items-center justify-between text-sm">
                    <div>
                      <p className="font-medium text-slate-900">{item.name}</p>
                      <p className="text-xs text-slate-500 font-mono tabular-nums">
                        {formatINR(item.unitPrice)}/{item.unit}
                      </p>
                    </div>
                    <span
                      className={`font-mono tabular-nums text-xs font-medium ${
                        isLow ? 'text-amber-700' : 'text-slate-700'
                      }`}
                    >
                      {item.quantity} {item.unit}
                      {isLow ? ' · Low' : ''}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
