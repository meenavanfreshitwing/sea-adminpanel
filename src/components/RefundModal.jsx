// Refund an online (Razorpay) payment: full or partial, with a reason.
// Cancelling a paid order already refunds it automatically; this is for partial refunds
// (missing / bad fish) and for retrying an automatic refund that failed.
import React, { useState } from 'react';
import { X, IndianRupee, Loader2 } from 'lucide-react';

const rupees = (n) => `₹${(Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Money paid online that can still be refunded. */
export const refundableAmount = (order) => {
  if (!order || order.paymentMethod !== 'razorpay' || !order.paymentId) return 0;
  if (!['completed', 'refunded'].includes(order.paymentStatus)) return 0;
  const paid = Number(order.finalAmount) || 0;
  return Math.max(0, Math.round((paid - (Number(order.refundedAmount) || 0)) * 100) / 100);
};

const STATUS = {
  pending: { label: 'On its way (5–7 days)', cls: 'bg-amber-100 text-amber-800' },
  processed: { label: 'Refunded', cls: 'bg-green-100 text-green-800' },
  failed: { label: 'Failed', cls: 'bg-red-100 text-red-700' },
};

/** Small list of an order's refunds for the order card. */
export function RefundSummary({ order }) {
  const refunds = order?.refunds || [];
  if (!refunds.length) return null;
  return (
    <div className="rounded-lg border border-purple-100 bg-purple-50/60 px-3 py-2 text-[11px]">
      <p className="mb-1 font-semibold text-purple-900">
        Refunds · {rupees(order.refundedAmount)} of {rupees(order.finalAmount)}
      </p>
      <ul className="space-y-1">
        {refunds.map((r, i) => {
          const s = STATUS[r.status] || STATUS.pending;
          return (
            <li key={r._id || r.refundId || i} className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-semibold text-gray-800">{rupees(r.amount)}</span>
              <span className={`rounded-full px-1.5 py-px text-[10px] font-medium ${s.cls}`}>{s.label}</span>
              <span className="text-gray-500">
                {r.initiatedBy === 'auto' ? 'Auto (cancelled)' : 'By admin'}
                {r.reason ? ` · ${r.reason}` : ''}
                {r.createdAt ? ` · ${new Date(r.createdAt).toLocaleDateString('en-IN')}` : ''}
              </span>
              {r.status === 'failed' && r.failureReason && <span className="w-full text-red-600">{r.failureReason}</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default function RefundModal({ order, onClose, onRefund }) {
  const max = refundableAmount(order);
  const [amount, setAmount] = useState(String(max));
  const [reason, setReason] = useState(order?.orderStatus === 'cancelled' ? 'Order cancelled' : '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const value = Number(amount);
  const valid = value > 0 && value <= max + 0.001;

  const submit = async (e) => {
    e.preventDefault();
    if (!valid) return setError(`Enter an amount between ₹1 and ${rupees(max)}`);
    if (!reason.trim()) return setError('Please write a reason (the customer sees it in the refund email)');
    setSaving(true);
    setError('');
    try {
      await onRefund(order, value, reason.trim());
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Refund failed');
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={saving ? undefined : onClose}>
      <form onSubmit={submit} onClick={e => e.stopPropagation()} className="w-full max-w-md rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b px-5 py-4">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-gray-800">
            <IndianRupee size={20} className="text-green-600" /> Refund order #{order.orderId}
          </h2>
          <button type="button" onClick={onClose} disabled={saving} className="rounded p-1 text-gray-400 hover:bg-gray-100" aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <div className="space-y-4 px-5 py-4 text-sm">
          <div className="grid grid-cols-3 gap-2 rounded-lg bg-gray-50 p-3 text-center">
            <div><p className="text-[11px] text-gray-500">Paid online</p><p className="font-semibold">{rupees(order.finalAmount)}</p></div>
            <div><p className="text-[11px] text-gray-500">Refunded</p><p className="font-semibold">{rupees(order.refundedAmount)}</p></div>
            <div><p className="text-[11px] text-gray-500">Can refund</p><p className="font-semibold text-green-700">{rupees(max)}</p></div>
          </div>

          {error && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-700">{error}</div>}

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-gray-600">Refund amount (₹)</span>
            <div className="flex gap-2">
              <input
                inputMode="decimal"
                value={amount}
                onChange={e => setAmount(e.target.value.replace(/[^0-9.]/g, ''))}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-green-500"
              />
              <button type="button" onClick={() => setAmount(String(max))} className="whitespace-nowrap rounded-lg border px-3 text-xs text-gray-700 hover:bg-gray-50">
                Full amount
              </button>
            </div>
            <span className="mt-1 block text-xs text-gray-500">Partial refund: type a smaller amount, e.g. for one missing fish.</span>
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-gray-600">Reason *</span>
            <input
              value={reason}
              onChange={e => setReason(e.target.value)}
              maxLength={200}
              placeholder="e.g. Seer fish 500 g was not available"
              className="w-full rounded-lg border border-gray-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-green-500"
            />
          </label>

          <p className="text-xs text-gray-500">
            The money goes back to the customer's card / UPI / bank through Razorpay and usually arrives in 5–7 working days.
            The customer gets an email and SMS. This cannot be undone.
          </p>
        </div>

        <div className="flex justify-end gap-2 border-t px-5 py-3">
          <button type="button" onClick={onClose} disabled={saving} className="rounded-lg border px-4 py-2 text-sm text-gray-700 hover:bg-gray-50">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || !valid}
            className="flex items-center gap-1.5 rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50"
          >
            {saving && <Loader2 size={16} className="animate-spin" />} Refund {valid ? rupees(value) : ''}
          </button>
        </div>
      </form>
    </div>
  );
}
