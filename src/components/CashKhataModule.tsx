import React, { useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import type { CashTransaction, InventoryItem } from '../shared/types';
import { formatINR, formatTimeShort } from '../utils/speech';

interface CashKhataModuleProps {
  transactions: CashTransaction[];
  inventory: InventoryItem[];
  onAddCashEntry: (payload: {
    type: 'sale' | 'udhar_payment' | 'expense';
    amount: number;
    paymentMethod: 'Cash' | 'UPI' | 'Card';
    note: string;
    items: Array<{ name: string; quantity: number; unit?: string }>;
  }) => Promise<void>;
}

export const CashKhataModule: React.FC<CashKhataModuleProps> = ({
  transactions,
  inventory,
  onAddCashEntry,
}) => {
  const [filter, setFilter] = useState<'all' | 'sale' | 'udhar_payment'>('all');
  const [search, setSearch] = useState('');

  // Quick Cash Sale Form
  const [selectedInvId, setSelectedInvId] = useState(inventory[0]?.id ?? '');
  const [qty, setQty] = useState('1');
  const [overrideAmount, setOverrideAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'Cash' | 'UPI' | 'Card'>('Cash');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const selectedItem = inventory.find((i) => i.id === selectedInvId);
  const autoTotal = selectedItem ? Math.round((Number(qty) || 0) * selectedItem.unitPrice * 100) / 100 : 0;

  const filteredTx = useMemo(() => {
    return transactions.filter((t) => {
      const matchesFilter = filter === 'all' ? true : t.type === filter;
      const matchesSearch =
        t.note.toLowerCase().includes(search.toLowerCase()) ||
        (t.customerName ?? '').toLowerCase().includes(search.toLowerCase());
      return matchesFilter && matchesSearch;
    });
  }, [transactions, filter, search]);

  const totalCashIn = transactions
    .filter((t) => t.type !== 'expense')
    .reduce((sum, t) => sum + t.amount, 0);

  const handleQuickSale = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericQty = Number(qty) || 0;
    const finalAmt =
      overrideAmount && Number(overrideAmount) > 0 ? Number(overrideAmount) : autoTotal;

    if (finalAmt <= 0) return;

    setSubmitting(true);
    try {
      await onAddCashEntry({
        type: 'sale',
        amount: finalAmt,
        paymentMethod,
        note: note.trim(),
        items:
          selectedItem && numericQty > 0
            ? [{ name: selectedItem.name, quantity: numericQty, unit: selectedItem.unit }]
            : [],
      });
      setOverrideAmount('');
      setNote('');
      setQty('1');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Cash &amp; Payment Khata</h1>
          <p className="text-sm text-slate-500">
            Direct counter sales, UPI receipts, and recovered udhar payments.
          </p>
        </div>
        <div className="text-right">
          <p className="text-xs text-slate-500">Total Cash &amp; Payments Received</p>
          <p className="text-lg font-semibold text-emerald-700 font-mono tabular-nums">
            {formatINR(totalCashIn)}
          </p>
        </div>
      </div>

      {/* Quick Cash Sale Bar */}
      <form
        onSubmit={handleQuickSale}
        className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Quick Counter Sale</h2>
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            Auto-calculated total: {formatINR(autoTotal)}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <select
            value={selectedInvId}
            onChange={(e) => setSelectedInvId(e.target.value)}
            aria-label="Select inventory item"
            className="sm:col-span-3 px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-slate-400"
          >
            <option value="">Custom Amount Only</option>
            {inventory.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name} (₹{i.unitPrice}/{i.unit})
              </option>
            ))}
          </select>

          <input
            type="number"
            min="0.5"
            step="0.5"
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            disabled={!selectedInvId}
            placeholder="Qty"
            className="sm:col-span-1 px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono tabular-nums disabled:opacity-50"
          />

          <input
            type="number"
            min="1"
            step="any"
            value={overrideAmount}
            onChange={(e) => setOverrideAmount(e.target.value)}
            placeholder={`Amount ₹ (${autoTotal || 0})`}
            className="sm:col-span-2 px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono tabular-nums focus:outline-none focus:bg-white focus:border-slate-400"
          />

          <select
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value as 'Cash' | 'UPI' | 'Card')}
            aria-label="Payment method"
            className="sm:col-span-2 px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-slate-400"
          >
            <option value="Cash">Cash</option>
            <option value="UPI">UPI</option>
            <option value="Card">Card</option>
          </select>

          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional note"
            className="sm:col-span-2 px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-slate-400"
          />

          <button
            type="submit"
            disabled={submitting}
            className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium rounded-lg whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Record Sale</span>
          </button>
        </div>
      </form>

      {/* Cash Ledger Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                filter === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              All Entries
            </button>
            <button
              type="button"
              onClick={() => setFilter('sale')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                filter === 'sale' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Direct Sales
            </button>
            <button
              type="button"
              onClick={() => setFilter('udhar_payment')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                filter === 'udhar_payment' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Udhar Payments
            </button>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter transactions..."
              className="w-full pl-9 pr-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-slate-400"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/50">
                <th className="py-3 px-4">Date &amp; Time</th>
                <th className="py-3 px-4">Description &amp; Items</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Mode</th>
                <th className="py-3 px-4 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredTx.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-500">
                    No cash or payment entries match this filter.
                  </td>
                </tr>
              ) : (
                filteredTx.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
                      {formatTimeShort(tx.date)}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">{tx.note}</p>
                      {tx.items.length > 0 && (
                        <p className="text-xs text-slate-500">
                          {tx.items
                            .map((i) => `${i.quantity} ${i.unit} ${i.name} (${formatINR(i.lineTotal)})`)
                            .join(' · ')}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {tx.type === 'sale' ? 'Cash Sale' : 'Udhar Payment'}
                      <span className="text-slate-400"> · {tx.source}</span>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {tx.paymentMethod}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700 whitespace-nowrap">
                      +{formatINR(tx.amount)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
