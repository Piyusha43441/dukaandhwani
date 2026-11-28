import React, { useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import type { InventoryItem, UnitType } from '../shared/types';
import { formatINR } from '../utils/speech';

interface InventoryModuleProps {
  inventory: InventoryItem[];
  onAddItem: (payload: {
    name: string;
    quantity: number;
    unit: UnitType;
    unitPrice: number;
    aliases: string;
  }) => Promise<void>;
  onUpdateItem: (
    id: string,
    payload: { addQuantity?: number; quantity?: number; unitPrice?: number }
  ) => Promise<void>;
}

export const InventoryModule: React.FC<InventoryModuleProps> = ({
  inventory,
  onAddItem,
  onUpdateItem,
}) => {
  const [search, setSearch] = useState('');
  const [stockFilter, setStockFilter] = useState<'all' | 'low'>('all');
  const [showAddForm, setShowAddForm] = useState(false);

  // Add item state
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('25');
  const [unit, setUnit] = useState<UnitType>('kg');
  const [unitPrice, setUnitPrice] = useState('50');
  const [aliases, setAliases] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Inline price editing
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editPrice, setEditPrice] = useState('');

  const filteredItems = useMemo(() => {
    return inventory.filter((item) => {
      const matchesSearch =
        item.name.toLowerCase().includes(search.toLowerCase()) ||
        item.aliases.some((a) => a.toLowerCase().includes(search.toLowerCase()));
      const matchesFilter =
        stockFilter === 'all' ? true : item.quantity <= item.lowStockThreshold;
      return matchesSearch && matchesFilter;
    });
  }, [inventory, search, stockFilter]);

  const totalStockValue = inventory.reduce(
    (sum, item) => sum + item.quantity * item.unitPrice,
    0
  );

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      await onAddItem({
        name: name.trim(),
        quantity: Number(quantity) || 0,
        unit,
        unitPrice: Number(unitPrice) || 1,
        aliases,
      });
      setName('');
      setQuantity('25');
      setUnitPrice('50');
      setAliases('');
      setShowAddForm(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSavePrice = async (id: string) => {
    const val = Number(editPrice);
    if (Number.isFinite(val) && val > 0) {
      await onUpdateItem(id, { unitPrice: val });
    }
    setEditingId(null);
    setEditPrice('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Storage &amp; Inventory</h1>
          <p className="text-sm text-slate-500">
            Live stock levels and unit prices used automatically for voice sales and udhar deductions.
          </p>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right">
            <p className="text-xs text-slate-500">Total Stock Value</p>
            <p className="text-lg font-semibold text-slate-900 font-mono tabular-nums">
              {formatINR(totalStockValue)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Stock Item</span>
          </button>
        </div>
      </div>

      {showAddForm && (
        <form
          onSubmit={handleAdd}
          className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
        >
          <label className="sm:col-span-3 space-y-1">
            <span className="text-xs font-medium text-slate-700">Item Name</span>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Besan (Gram Flour)"
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-slate-400"
            />
          </label>
          <label className="sm:col-span-2 space-y-1">
            <span className="text-xs font-medium text-slate-700">Initial Qty</span>
            <input
              type="number"
              min="0"
              step="0.5"
              required
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono tabular-nums"
            />
          </label>
          <label className="sm:col-span-1 space-y-1">
            <span className="text-xs font-medium text-slate-700">Unit</span>
            <select
              value={unit}
              onChange={(e) => setUnit(e.target.value as UnitType)}
              className="w-full px-2.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            >
              <option value="kg">kg</option>
              <option value="g">g</option>
              <option value="L">L</option>
              <option value="ml">ml</option>
              <option value="pkt">pkt</option>
              <option value="pcs">pcs</option>
            </select>
          </label>
          <label className="sm:col-span-2 space-y-1">
            <span className="text-xs font-medium text-slate-700">Unit Price (₹)</span>
            <input
              type="number"
              min="1"
              step="any"
              required
              value={unitPrice}
              onChange={(e) => setUnitPrice(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono tabular-nums"
            />
          </label>
          <label className="sm:col-span-2 space-y-1">
            <span className="text-xs font-medium text-slate-700">Voice Aliases</span>
            <input
              type="text"
              value={aliases}
              onChange={(e) => setAliases(e.target.value)}
              placeholder="besan, बेसन"
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
          </label>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={submitting}
              className="w-full px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium rounded-lg cursor-pointer"
            >
              Save Item
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setStockFilter('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                stockFilter === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              All Items ({inventory.length})
            </button>
            <button
              type="button"
              onClick={() => setStockFilter('low')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                stockFilter === 'low' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Low Stock ({inventory.filter((i) => i.quantity <= i.lowStockThreshold).length})
            </button>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search item or Hindi alias..."
              className="w-full pl-9 pr-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-slate-400"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/50">
                <th className="py-3 px-4">Item &amp; Voice Aliases</th>
                <th className="py-3 px-4 text-right">Available Stock</th>
                <th className="py-3 px-4 text-right">Unit Price</th>
                <th className="py-3 px-4 text-right">Stock Value</th>
                <th className="py-3 px-4 text-right">Quick Restock</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-500">
                    No inventory items match this filter.
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => {
                  const isLow = item.quantity <= item.lowStockThreshold;
                  const value = item.quantity * item.unitPrice;
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900">{item.name}</p>
                        <p className="text-xs text-slate-400">
                          {item.aliases.slice(0, 4).join(' · ')}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <span
                          className={`font-mono tabular-nums font-semibold ${
                            isLow ? 'text-amber-700' : 'text-slate-900'
                          }`}
                        >
                          {item.quantity} {item.unit}
                        </span>
                        {isLow && (
                          <span className="ml-2 text-xs font-medium text-amber-700">
                            · Low stock
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        {editingId === item.id ? (
                          <span className="inline-flex items-center gap-1">
                            <input
                              type="number"
                              min="1"
                              step="any"
                              value={editPrice}
                              onChange={(e) => setEditPrice(e.target.value)}
                              className="w-20 px-2 py-1 text-xs border border-slate-300 rounded text-right"
                            />
                            <button
                              type="button"
                              onClick={() => handleSavePrice(item.id)}
                              className="px-2 py-1 text-xs bg-slate-900 text-white rounded cursor-pointer"
                            >
                              Save
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(item.id);
                              setEditPrice(String(item.unitPrice));
                            }}
                            title="Click to edit unit price"
                            className="text-slate-700 hover:text-slate-950 underline decoration-slate-300 underline-offset-4 cursor-pointer"
                          >
                            {formatINR(item.unitPrice)}/{item.unit}
                          </button>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {formatINR(value)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onUpdateItem(item.id, { addQuantity: 5 })}
                            className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
                          >
                            +5 {item.unit}
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateItem(item.id, { addQuantity: 10 })}
                            className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
                          >
                            +10 {item.unit}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
