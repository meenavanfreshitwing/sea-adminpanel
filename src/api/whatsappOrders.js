// src/api/whatsappOrders.js — orders received on WhatsApp, typed in by the admin
import api from './axiosConfig';

export const whatsappOrdersAPI = {
  // Existing customer by phone + their last address (to fill the form)
  lookupCustomer: (phone) => api.get('/admin/whatsapp/customer', { params: { phone } }),
  // Server-priced lines and totals for the current form, nothing saved
  quote: (body) => api.post('/admin/orders/whatsapp/quote', body),
  create: (body) => api.post('/admin/orders/whatsapp', body),
  update: (id, body) => api.put(`/admin/orders/${id}/whatsapp`, body),
  getOrder: (id) => api.get(`/admin/orders/${id}`),

  // Catalogue for the form
  products: () => api.get('/products'),
  addons: () => api.get('/addons'),
  bookingConfig: () => api.get('/admin/booking/config'),
};

// Today / tomorrow as 'YYYY-MM-DD' in India time
export const istDate = (addDays = 0) =>
  new Date(Date.now() + 5.5 * 36e5 + addDays * 864e5).toISOString().slice(0, 10);
