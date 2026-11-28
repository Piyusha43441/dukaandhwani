import React, { useMemo, useState } from 'react';
import {
  Check,
  Edit3,
  FileImage,
  MapPin,
  Phone,
  Plus,
  QrCode,
  Search,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import type { BillAttachment, InventoryItem, UdharCustomer } from '../shared/types';
import { formatINR, formatTimeShort } from '../utils/speech';

interface UdharKhataModuleProps {
  customers: UdharCustomer[];
  inventory: InventoryItem[];
  onAddEntry: (payload: {
    customerName: string;
    type: 'credit' | 'payment';
    amount: number;
    note: string;
    items: Array<{ name: string; quantity: number; unit?: string }>;
    paymentMode?: 'Cash' | 'UPI QR' | 'Bank';
    qrReference?: string;
    billAttachment?: BillAttachment;
  }) => Promise<void>;
  onAddCustomer: (payload: {
    name: string;
    phone?: string;
    address?: string;
    upiId?: string;
  }) => Promise<void>;
  onUpdateCustomer: (
    id: string,
    payload: {
      name?: string;
      phone?: string;
      address?: string;
      upiId?: string;
    }
  ) => Promise<void>;
  onAttachBillToEntry: (
    customerId: string,
    entryId: string,
    billAttachment: BillAttachment
  ) => Promise<void>;
}

function readImageAsAttachment(file: File): Promise<BillAttachment | null> {
  return new Promise((resolve) => {
    if (!/^image\/(png|jpeg|jpg|webp)$/.test(file.type) || file.size > 1_800_000) {
      resolve(null);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve({
          fileName: file.name,
          mimeType: file.type,
          dataUrl: reader.result,
          uploadedAt: new Date().toISOString(),
        });
      } else {
        resolve(null);
      }
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

// Deterministic clean 21x21 visual QR matrix derived from UPI string
function DeterministicQrSvg({ payload }: { payload: string }) {
  const size = 21;
  const cells: boolean[][] = [];
  let seed = 2166136261;
  for (let i = 0; i < payload.length; i++) {
    seed ^= payload.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }

  const isFinder = (r: number, c: number) => {
    const inTopLeft = r < 7 && c < 7;
    const inTopRight = r < 7 && c >= size - 7;
    const inBottomLeft = r >= size - 7 && c < 7;
    return inTopLeft || inTopRight || inBottomLeft;
  };

  const finderPixel = (r: number, c: number) => {
    const lr = r >= size - 7 ? r - (size - 7) : r;
    const lc = c >= size - 7 ? c - (size - 7) : c;
    if (lr === 0 || lr === 6 || lc === 0 || lc === 6) return true;
    if (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4) return true;
    return false;
  };

  for (let r = 0; r < size; r++) {
    const row: boolean[] = [];
    for (let c = 0; c < size; c++) {
      if (isFinder(r, c)) {
        row.push(finderPixel(r, c));
      } else if (r === 6 || c === 6) {
        row.push((r + c) % 2 === 0);
      } else {
        seed ^= (r * 31 + c * 17) & 0xff;
        seed = Math.imul(seed, 16777619);
        row.push((seed & 1) === 1);
      }
    }
    cells.push(row);
  }

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      className="w-36 h-36 bg-white p-2 border border-slate-200 rounded-lg"
      role="img"
      aria-label="UPI Payment QR Code"
    >
      {cells.map((row, r) =>
        row.map((on, c) =>
          on ? <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#0F172A" /> : null
        )
      )}
    </svg>
  );
}

export const UdharKhataModule: React.FC<UdharKhataModuleProps> = ({
  customers,
  inventory,
  onAddEntry,
  onAddCustomer,
  onUpdateCustomer,
  onAttachBillToEntry,
}) => {
  const [search, setSearch] = useState('');
  const [balanceFilter, setBalanceFilter] = useState<'all' | 'due' | 'settled'>('all');
  const [selectedId, setSelectedId] = useState<string>(customers[0]?.id ?? '');

  // Add customer inline state
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerPhone, setNewCustomerPhone] = useState('');
  const [newCustomerAddress, setNewCustomerAddress] = useState('');
  const [newCustomerUpi, setNewCustomerUpi] = useState('');
  const [showAddCustomer, setShowAddCustomer] = useState(false);

  // Edit profile state
  const [editingProfile, setEditingProfile] = useState(false);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editUpi, setEditUpi] = useState('');

  // QR payment modal state
  const [showQrPanel, setShowQrPanel] = useState(false);
  const [qrAmount, setQrAmount] = useState('');
  const [qrRef, setQrRef] = useState('');

  // Attachment preview modal
  const [previewAttachment, setPreviewAttachment] = useState<BillAttachment | null>(null);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);

  // Entry form state
  const [entryType, setEntryType] = useState<'credit' | 'payment'>('credit');
  const [entryAmount, setEntryAmount] = useState('');
  const [entryNote, setEntryNote] = useState('');
  const [paymentMode, setPaymentMode] = useState<'Cash' | 'UPI QR' | 'Bank'>('Cash');
  const [qrReferenceInput, setQrReferenceInput] = useState('');
  const [pendingAttachment, setPendingAttachment] = useState<BillAttachment | undefined>(undefined);
  const [selectedInvId, setSelectedInvId] = useState('');
  const [selectedInvQty, setSelectedInvQty] = useState('1');
  const [submitting, setSubmitting] = useState(false);

  const filteredCustomers = useMemo(() => {
    return customers.filter((c) => {
      const q = search.toLowerCase();
      const matchesSearch =
        c.name.toLowerCase().includes(q) ||
        (c.phone ?? '').toLowerCase().includes(q) ||
        (c.address ?? '').toLowerCase().includes(q);
      const matchesBalance =
        balanceFilter === 'all'
          ? true
          : balanceFilter === 'due'
            ? c.balance > 0
            : c.balance === 0;
      return matchesSearch && matchesBalance;
    });
  }, [customers, search, balanceFilter]);

  const activeCustomer =
    customers.find((c) => c.id === selectedId) ?? filteredCustomers[0] ?? customers[0];

  const totalPending = customers.reduce((sum, c) => sum + c.balance, 0);

  const openEditProfile = () => {
    if (!activeCustomer) return;
    setEditName(activeCustomer.name);
    setEditPhone(activeCustomer.phone ?? '');
    setEditAddress(activeCustomer.address ?? '');
    setEditUpi(activeCustomer.upiId ?? '');
    setEditingProfile(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCustomer || !editName.trim()) return;
    setSubmitting(true);
    try {
      await onUpdateCustomer(activeCustomer.id, {
        name: editName.trim(),
        phone: editPhone.trim(),
        address: editAddress.trim(),
        upiId: editUpi.trim(),
      });
      setEditingProfile(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustomerName.trim()) return;
    setSubmitting(true);
    try {
      await onAddCustomer({
        name: newCustomerName.trim(),
        phone: newCustomerPhone.trim() || undefined,
        address: newCustomerAddress.trim() || undefined,
        upiId: newCustomerUpi.trim() || undefined,
      });
      setNewCustomerName('');
      setNewCustomerPhone('');
      setNewCustomerAddress('');
      setNewCustomerUpi('');
      setShowAddCustomer(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleNewEntryFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAttachmentError(null);
    const att = await readImageAsAttachment(file);
    if (!att) {
      setAttachmentError('Please select a PNG, JPG, or WEBP image under 1.8 MB.');
      return;
    }
    setPendingAttachment(att);
  };

  const handleExistingEntryFile = async (
    entryId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file || !activeCustomer) return;
    setAttachmentError(null);
    const att = await readImageAsAttachment(file);
    if (!att) {
      setAttachmentError('Please select a PNG, JPG, or WEBP image under 1.8 MB.');
      return;
    }
    await onAttachBillToEntry(activeCustomer.id, entryId, att);
  };

  const handleEntrySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCustomer) return;

    const inv = inventory.find((i) => i.id === selectedInvId);
    const qty = Number(selectedInvQty) || 0;
    const items =
      entryType === 'credit' && inv && qty > 0
        ? [{ name: inv.name, quantity: qty, unit: inv.unit }]
        : [];

    const parsedAmt = Number(entryAmount);
    const computedAmt =
      Number.isFinite(parsedAmt) && parsedAmt > 0
        ? parsedAmt
        : inv && qty > 0
          ? qty * inv.unitPrice
          : 0;

    if (computedAmt <= 0) return;

    setSubmitting(true);
    try {
      await onAddEntry({
        customerName: activeCustomer.name,
        type: entryType,
        amount: computedAmt,
        note: entryNote.trim(),
        items,
        paymentMode: entryType === 'payment' ? paymentMode : undefined,
        qrReference: entryType === 'payment' ? qrReferenceInput.trim() || undefined : undefined,
        billAttachment: pendingAttachment,
      });
      setEntryAmount('');
      setEntryNote('');
      setQrReferenceInput('');
      setPendingAttachment(undefined);
      setSelectedInvId('');
      setSelectedInvQty('1');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecordQrPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCustomer) return;
    const amt = Number(qrAmount) || activeCustomer.balance;
    if (amt <= 0) return;
    const ref = qrRef.trim() || `UPI-${Math.floor(100000 + Math.random() * 900000)}`;
    setSubmitting(true);
    try {
      await onAddEntry({
        customerName: activeCustomer.name,
        type: 'payment',
        amount: amt,
        note: `UPI QR settlement (${ref})`,
        items: [],
        paymentMode: 'UPI QR',
        qrReference: ref,
      });
      setShowQrPanel(false);
      setQrAmount('');
      setQrRef('');
    } finally {
      setSubmitting(false);
    }
  };

  const upiUri = activeCustomer
    ? `upi://pay?pa=${encodeURIComponent(
        activeCustomer.upiId || 'dukaandhwani@upi'
      )}&pn=${encodeURIComponent('DukaanDhwani Store')}&am=${encodeURIComponent(
        String(Number(qrAmount) || activeCustomer.balance || 0)
      )}&cu=INR`
    : '';

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Customer Profiles &amp; Udhar Khata
          </h1>
          <p className="text-sm text-slate-500">
            Manage customer contact details, credit balances, digital bill attachments, and UPI QR records.
          </p>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right">
            <p className="text-xs text-slate-500">Net Receivable Balance</p>
            <p className="text-lg font-semibold text-rose-700 font-mono tabular-nums">
              {formatINR(totalPending)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddCustomer((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Add Customer</span>
          </button>
        </div>
      </div>

      {showAddCustomer && (
        <form
          onSubmit={handleCreateCustomer}
          className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
        >
          <label className="sm:col-span-3 space-y-1">
            <span className="text-xs font-medium text-slate-700">Customer Name</span>
            <input
              type="text"
              required
              value={newCustomerName}
              onChange={(e) => setNewCustomerName(e.target.value)}
              placeholder="e.g. Gupta ji"
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-slate-400"
            />
          </label>
          <label className="sm:col-span-2 space-y-1">
            <span className="text-xs font-medium text-slate-700">Mobile Number</span>
            <input
              type="text"
              value={newCustomerPhone}
              onChange={(e) => setNewCustomerPhone(e.target.value)}
              placeholder="98765-00000"
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-slate-400"
            />
          </label>
          <label className="sm:col-span-3 space-y-1">
            <span className="text-xs font-medium text-slate-700">Address</span>
            <input
              type="text"
              value={newCustomerAddress}
              onChange={(e) => setNewCustomerAddress(e.target.value)}
              placeholder="Street / Sector / Colony"
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-slate-400"
            />
          </label>
          <label className="sm:col-span-2 space-y-1">
            <span className="text-xs font-medium text-slate-700">UPI ID (Optional)</span>
            <input
              type="text"
              value={newCustomerUpi}
              onChange={(e) => setNewCustomerUpi(e.target.value)}
              placeholder="name@upi"
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-slate-400"
            />
          </label>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={submitting}
              className="w-full px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium rounded-lg cursor-pointer"
            >
              Save Profile
            </button>
          </div>
        </form>
      )}

      {/* Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Customer Directory */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-100 space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, phone, address..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-slate-400"
              />
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['all', 'due', 'settled'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setBalanceFilter(f)}
                  className={`flex-1 px-2.5 py-1.5 text-xs font-medium rounded-md capitalize transition-colors cursor-pointer ${
                    balanceFilter === f
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-slate-100 max-h-[600px] overflow-y-auto">
            {filteredCustomers.length === 0 ? (
              <p className="p-6 text-center text-sm text-slate-500">
                No customers match your filter.
              </p>
            ) : (
              filteredCustomers.map((cust) => {
                const isSelected = activeCustomer?.id === cust.id;
                return (
                  <button
                    key={cust.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(cust.id);
                      setEditingProfile(false);
                      setShowQrPanel(false);
                    }}
                    className={`w-full text-left px-4 py-3.5 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      isSelected ? 'bg-slate-100/80' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">{cust.name}</p>
                      <p className="text-xs text-slate-500 truncate">
                        {cust.phone ? `${cust.phone} · ` : ''}
                        {cust.entries.length} entr{cust.entries.length === 1 ? 'y' : 'ies'}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p
                        className={`text-sm font-semibold font-mono tabular-nums ${
                          cust.balance > 0 ? 'text-rose-700' : 'text-emerald-700'
                        }`}
                      >
                        {formatINR(cust.balance)}
                      </p>
                      <p className="text-xs text-slate-400">
                        {cust.balance > 0 ? 'Due' : 'Settled'}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Active Customer Profile & Ledger */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          {!activeCustomer ? (
            <p className="py-12 text-center text-sm text-slate-500">
              Select or add a customer to view their profile and Udhar Khata.
            </p>
          ) : (
            <>
              {/* Customer Profile Summary */}
              <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-3">
                    <h2 className="text-lg font-bold text-slate-900">{activeCustomer.name}</h2>
                    <button
                      type="button"
                      onClick={openEditProfile}
                      className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit Profile</span>
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                    <span>Entry date: {formatTimeShort(activeCustomer.createdAt)}</span>
                    <span className="inline-flex items-center gap-1">
                      <Phone className="w-3.5 h-3.5 text-slate-400" />
                      <span>{activeCustomer.phone || 'No mobile'}</span>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-slate-400" />
                      <span>{activeCustomer.address || 'No address'}</span>
                    </span>
                    {activeCustomer.upiId && (
                      <span className="font-mono text-slate-600">
                        UPI: {activeCustomer.upiId}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() => {
                      setQrAmount(activeCustomer.balance > 0 ? String(activeCustomer.balance) : '');
                      setShowQrPanel((v) => !v);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <QrCode className="w-4 h-4" />
                    <span>UPI QR Collect</span>
                  </button>
                  <div className="text-right">
                    <p className="text-xs text-slate-500">Running Balance</p>
                    <p
                      className={`text-2xl font-bold font-mono tabular-nums ${
                        activeCustomer.balance > 0 ? 'text-rose-700' : 'text-emerald-700'
                      }`}
                    >
                      {formatINR(activeCustomer.balance)}
                    </p>
                  </div>
                </div>
              </div>

              {/* Inline Edit Profile Form */}
              {editingProfile && (
                <form
                  onSubmit={handleSaveProfile}
                  className="p-4 bg-slate-50 border border-slate-200 rounded-lg grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
                >
                  <label className="sm:col-span-3 space-y-1">
                    <span className="text-xs font-medium text-slate-700">Name</span>
                    <input
                      type="text"
                      required
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-200 rounded-md"
                    />
                  </label>
                  <label className="sm:col-span-3 space-y-1">
                    <span className="text-xs font-medium text-slate-700">Mobile Number</span>
                    <input
                      type="text"
                      value={editPhone}
                      onChange={(e) => setEditPhone(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-200 rounded-md"
                    />
                  </label>
                  <label className="sm:col-span-4 space-y-1">
                    <span className="text-xs font-medium text-slate-700">Address</span>
                    <input
                      type="text"
                      value={editAddress}
                      onChange={(e) => setEditAddress(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-200 rounded-md"
                    />
                  </label>
                  <label className="sm:col-span-2 space-y-1">
                    <span className="text-xs font-medium text-slate-700">UPI ID</span>
                    <input
                      type="text"
                      value={editUpi}
                      onChange={(e) => setEditUpi(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-200 rounded-md"
                    />
                  </label>
                  <div className="sm:col-span-12 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingProfile(false)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex items-center gap-1 px-3.5 py-1.5 bg-slate-900 text-white text-xs font-medium rounded-md cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Save Profile</span>
                    </button>
                  </div>
                </form>
              )}

              {/* UPI QR Payment Collector Panel */}
              {showQrPanel && (
                <form
                  onSubmit={handleRecordQrPayment}
                  className="p-4 bg-slate-50 border border-slate-200 rounded-lg flex flex-col sm:flex-row items-center gap-5"
                >
                  <DeterministicQrSvg payload={upiUri} />
                  <div className="flex-1 w-full space-y-3">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        Scan &amp; Record UPI QR Payment
                      </h3>
                      <p className="text-xs text-slate-500 font-mono break-all">
                        {activeCustomer.upiId || 'dukaandhwani@upi'} · {activeCustomer.name}
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="number"
                        min="1"
                        step="any"
                        required
                        value={qrAmount}
                        onChange={(e) => setQrAmount(e.target.value)}
                        placeholder="Amount ₹"
                        className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg font-mono tabular-nums"
                      />
                      <input
                        type="text"
                        value={qrRef}
                        onChange={(e) => setQrRef(e.target.value)}
                        placeholder="UTR / QR Ref (optional)"
                        className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg font-mono"
                      />
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowQrPanel(false)}
                        className="px-3 py-1.5 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        Close
                      </button>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium rounded-lg cursor-pointer"
                      >
                        Record QR Payment
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {attachmentError && (
                <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                  {attachmentError}
                </p>
              )}

              {/* Manual Entry Form for Selected Customer */}
              <form
                onSubmit={handleEntrySubmit}
                className="p-4 bg-slate-50 border border-slate-200/80 rounded-lg space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setEntryType('credit')}
                      className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                        entryType === 'credit'
                          ? 'bg-white text-rose-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Give Udhar (+)
                    </button>
                    <button
                      type="button"
                      onClick={() => setEntryType('payment')}
                      className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                        entryType === 'payment'
                          ? 'bg-white text-emerald-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Receive Payment (-)
                    </button>
                  </div>
                  <span className="text-xs text-slate-500">
                    Voice example: “{activeCustomer.name} ko 200 ka udhari”
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  {entryType === 'credit' ? (
                    <>
                      <select
                        value={selectedInvId}
                        onChange={(e) => setSelectedInvId(e.target.value)}
                        aria-label="Optional stock item"
                        className="sm:col-span-4 px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400"
                      >
                        <option value="">Optional: Deduct Stock Item</option>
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
                        value={selectedInvQty}
                        onChange={(e) => setSelectedInvQty(e.target.value)}
                        disabled={!selectedInvId}
                        placeholder="Qty"
                        className="sm:col-span-2 px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg font-mono tabular-nums disabled:bg-slate-100"
                      />
                    </>
                  ) : (
                    <>
                      <select
                        value={paymentMode}
                        onChange={(e) =>
                          setPaymentMode(e.target.value as 'Cash' | 'UPI QR' | 'Bank')
                        }
                        aria-label="Payment mode"
                        className="sm:col-span-3 px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                      >
                        <option value="Cash">Cash</option>
                        <option value="UPI QR">UPI QR</option>
                        <option value="Bank">Bank Transfer</option>
                      </select>
                      {paymentMode === 'UPI QR' && (
                        <input
                          type="text"
                          value={qrReferenceInput}
                          onChange={(e) => setQrReferenceInput(e.target.value)}
                          placeholder="UPI Ref ID"
                          className="sm:col-span-3 px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg font-mono"
                        />
                      )}
                    </>
                  )}

                  <input
                    type="number"
                    min="1"
                    step="any"
                    value={entryAmount}
                    onChange={(e) => setEntryAmount(e.target.value)}
                    placeholder={
                      selectedInvId
                        ? 'Auto or ₹'
                        : entryType === 'credit'
                          ? 'Udhar Amount (₹)'
                          : 'Payment (₹)'
                    }
                    className="sm:col-span-3 px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg font-mono tabular-nums focus:outline-none focus:border-slate-400"
                  />
                  <input
                    type="text"
                    value={entryNote}
                    onChange={(e) => setEntryNote(e.target.value)}
                    placeholder="Note (optional)"
                    className="sm:col-span-3 px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-600 hover:text-slate-900 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {pendingAttachment
                        ? `Attached: ${pendingAttachment.fileName}`
                        : 'Attach Digital Bill / Photo'}
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleNewEntryFile}
                      className="hidden"
                    />
                  </label>

                  <button
                    type="submit"
                    disabled={submitting}
                    className={`inline-flex items-center gap-1.5 px-4 py-2 text-white text-sm font-medium rounded-lg whitespace-nowrap cursor-pointer ${
                      entryType === 'credit'
                        ? 'bg-rose-700 hover:bg-rose-800'
                        : 'bg-emerald-700 hover:bg-emerald-800'
                    }`}
                  >
                    <Plus className="w-4 h-4" />
                    <span>{entryType === 'credit' ? 'Add Udhar Entry' : 'Record Payment'}</span>
                  </button>
                </div>
              </form>

              {/* Customer Entry History Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                      <th className="py-2.5 pr-4">Date &amp; Time</th>
                      <th className="py-2.5 pr-4">Details &amp; Items</th>
                      <th className="py-2.5 pr-4">Mode / Bill</th>
                      <th className="py-2.5 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {activeCustomer.entries.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-slate-500">
                          No entries recorded for {activeCustomer.name} yet.
                        </td>
                      </tr>
                    ) : (
                      activeCustomer.entries.map((entry) => (
                        <tr key={entry.id} className="hover:bg-slate-50/70">
                          <td className="py-3 pr-4 text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
                            {formatTimeShort(entry.date)}
                          </td>
                          <td className="py-3 pr-4">
                            <p className="text-slate-900">{entry.note}</p>
                            {entry.items.length > 0 && (
                              <p className="text-xs text-slate-500">
                                {entry.items
                                  .map((i) => `${i.quantity} ${i.unit} ${i.name}`)
                                  .join(' · ')}
                              </p>
                            )}
                          </td>
                          <td className="py-3 pr-4 text-xs whitespace-nowrap">
                            <div className="flex flex-col gap-1">
                              <span
                                className={`font-medium ${
                                  entry.type === 'credit' ? 'text-rose-700' : 'text-emerald-700'
                                }`}
                              >
                                {entry.type === 'credit'
                                  ? 'Udhar'
                                  : entry.paymentMode || 'Payment'}
                                {entry.qrReference ? ` · ${entry.qrReference}` : ''}
                              </span>
                              {entry.billAttachment ? (
                                <button
                                  type="button"
                                  onClick={() => setPreviewAttachment(entry.billAttachment ?? null)}
                                  className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-950 underline decoration-slate-300 underline-offset-2 cursor-pointer"
                                >
                                  <FileImage className="w-3.5 h-3.5" />
                                  <span>View Bill</span>
                                </button>
                              ) : (
                                <label className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-900 cursor-pointer">
                                  <Upload className="w-3 h-3" />
                                  <span>Attach bill</span>
                                  <input
                                    type="file"
                                    accept="image/png,image/jpeg,image/webp"
                                    onChange={(e) => handleExistingEntryFile(entry.id, e)}
                                    className="hidden"
                                  />
                                </label>
                              )}
                            </div>
                          </td>
                          <td
                            className={`py-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                              entry.type === 'credit' ? 'text-rose-700' : 'text-emerald-700'
                            }`}
                          >
                            {entry.type === 'credit' ? '+' : '-'}
                            {formatINR(entry.amount)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Digital Bill Attachment Lightbox */}
      {previewAttachment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-slate-900 truncate">
                {previewAttachment.fileName}
              </p>
              <button
                type="button"
                onClick={() => setPreviewAttachment(null)}
                aria-label="Close bill preview"
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={previewAttachment.dataUrl}
              alt={previewAttachment.fileName}
              className="w-full max-h-[70vh] object-contain rounded-lg border border-slate-100 bg-slate-50"
            />
          </div>
        </div>
      )}
    </div>
  );
};
