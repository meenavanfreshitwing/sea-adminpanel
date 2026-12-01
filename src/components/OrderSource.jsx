// Where an order came from: App, Website or WhatsApp (typed in by the admin).
import React from 'react';

export const ORDER_SOURCES = {
  app: { label: 'App', icon: '📱', cls: 'bg-indigo-100 text-indigo-800 border-indigo-200' },
  website: { label: 'Website', icon: '🌐', cls: 'bg-sky-100 text-sky-800 border-sky-200' },
  whatsapp: { label: 'WhatsApp', icon: '💬', cls: 'bg-green-100 text-green-800 border-green-200' },
  // Orders placed before the source was recorded
  unknown: { label: 'App / Website', icon: '🛒', cls: 'bg-gray-100 text-gray-600 border-gray-200' },
};

export const sourceOf = (order) => (ORDER_SOURCES[order?.source] ? order.source : 'unknown');

export function OrderSourceBadge({ order }) {
  const s = ORDER_SOURCES[sourceOf(order)];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap ${s.cls}`}>
      <span aria-hidden="true">{s.icon}</span> {s.label} order
    </span>
  );
}

/** WhatsApp orders can be edited until the delivery partner picks them up. */
export const canEditWhatsAppOrder = (order) =>
  order?.source === 'whatsapp' &&
  !['cancelled', 'delivered'].includes(order.orderStatus) &&
  !['picked_up', 'delivered'].includes(order.deliveryStatus);
