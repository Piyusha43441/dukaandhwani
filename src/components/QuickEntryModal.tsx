import React, { useState } from 'react';
import { X } from 'lucide-react';
import type { InventoryItem, UdharCustomer } from '../shared/types';
import { formatINR } from '../utils/speech';

interface QuickEntryModalProps {
  isOpen: boolean;
  onClose: () => void;
  customers: UdharCustomer[];
  inventory: InventoryItem[];
  onAddCashSale: (payload: {
    type: 'sale';
    amount: number;
    paymentMethod: 'Cash' | 'UPI' | 'Card';
    note: string;
    items: Array<{ name: string; quantity: number; unit?: string }>;
  }) => Promise<void>;
  onAddUdharEntry: (payload: {
    customerName: string;
    type: 'credit' | 'payment';
    amount: number;
    note: string;
    items: Array<{ name: string; quantity: number; unit?: string }>;
  }) => Promise<void>;
}

export const QuickEntryModal: React.FC<QuickEntryModalProps> = ({
  isOpen,
  onClose,
  customers,
  inventory,
  onAddCashSale,
  onAddUdharEntry,
}) => {
  const [mode, setMode] = useState<'cash' | 'udhar_credit' | 'udhar_payment'>('cash');
  const [customerName, setCustomerName] = useState(customers[0]?.name ?? 'Sharma ji');
  const [invId, setInvId] = useState(inventory[0]?.id ?? '');
  const [qty, setQty] = useState('1');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'Cash' | 'UPI' | 'Card'>('Cash');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const selectedItem = inventory.find((i) => i.id === invId);
  const autoAmount =
    selectedItem && mode !== 'udhar_payment'
      ? Math.round((Number(qty) || 0) * selectedItem.unitPrice * 100) / 100
      : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericQty = Number(qty) || 0;
    const finalAmount = Number(amount) > 0 ? Number(amount) : autoAmount;
    if (finalAmount <= 0) return;

    const items =
      selectedItem && numericQty > 0 && mode !== 'udhar_payment'
        ? [{ name: selectedItem.name, quantity: numericQty, unit: selectedItem.unit }]
        : [];

    setSubmitting(true);
    try {
      if (mode === 'cash') {
        await onAddCashSale({
          type: 'sale',
          amount: finalAmount,
          paymentMethod,
          note: note.trim(),
          items,
        });
      } else {
        await onAddUdharEntry({
          customerName: customerName.trim() || 'Walk-in Customer',
          type: mode === 'udhar_credit' ? 'credit' : 'payment',
          amount: finalAmount,
          note: note.trim(),
          items,
        });
      }
      setAmount('');
      setNote('');
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-entry-title"
        className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-6 space-y-5"
      >
        <div className="flex items-center justify-between">
          <h2 id="quick-entry-title" className="text-lg font-bold text-slate-900">
            New Bookkeeping Entry
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setMode('cash')}
            className={`flex-1 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              mode === 'cash' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Cash Sale
          </button>
          <button
            type="button"
            onClick={() => setMode('udhar_credit')}
            className={`flex-1 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              mode === 'udhar_credit' ? 'bg-white text-rose-700 shadow-xs' : 'text-slate-600'
            }`}
          >
            Give Udhar
          </button>
          <button
            type="button"
            onClick={() => setMode('udhar_payment')}
            className={`flex-1 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              mode === 'udhar_payment' ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-600'
            }`}
          >
            Receive Jama
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode !== 'cash' && (
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Customer Name</span>
              <input
                type="text"
                required
                list="udhar-customers-datalist"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="e.g. Sharma ji, A, B"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-slate-400"
              />
              <datalist id="udhar-customers-datalist">
                {customers.map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>
            </label>
          )}

          {mode !== 'udhar_payment' && (
            <div className="grid grid-cols-3 gap-3">
              <label className="col-span-2 space-y-1">
                <span className="text-xs font-medium text-slate-700">Inventory Item</span>
                <select
                  value={invId}
                  onChange={(e) => setInvId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="">None (Amount only)</option>
                  {inventory.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} (₹{i.unitPrice}/{i.unit})
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-xs font-medium text-slate-700">Quantity</span>
                <input
                  type="number"
                  min="0.5"
                  step="0.5"
                  disabled={!invId}
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono tabular-nums disabled:opacity-50"
                />
              </label>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-xs font-medium text-slate-700">
                Amount ₹ {autoAmount > 0 ? `(Auto: ${formatINR(autoAmount)})` : ''}
              </span>
              <input
                type="number"
                min="1"
                step="any"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder={autoAmount > 0 ? String(autoAmount) : 'Enter ₹ amount'}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono tabular-nums focus:outline-none focus:bg-white focus:border-slate-400"
              />
            </label>

            {mode === 'cash' ? (
              <label className="space-y-1">
                <span className="text-xs font-medium text-slate-700">Payment Mode</span>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as 'Cash' | 'UPI' | 'Card')}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="Cash">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="Card">Card</option>
                </select>
              </label>
            ) : (
              <label className="space-y-1">
                <span className="text-xs font-medium text-slate-700">Note</span>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Optional remark"
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </label>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-lg cursor-pointer"
            >
              {submitting ? 'Saving...' : 'Save Entry'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
