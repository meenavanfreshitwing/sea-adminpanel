// WhatsApp Orders — the admin types in an order a customer sent on WhatsApp.
// Prices, stock and totals always come from the server (same as app/website orders);
// the order then follows the normal Orders page / delivery partner flow.
// /whatsapp-orders            → new order
// /whatsapp-orders/:id/edit   → edit a WhatsApp order (until it is picked up)
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { MessageCircle, Search, Plus, Minus, Trash2, Loader2, User, MapPin, Package, CalendarDays, CheckCircle2, CookingPot } from 'lucide-react';
import { FaSignOutAlt } from 'react-icons/fa';
import Sidebar from '../components/Sidebar';
import { useAuth } from '../contexts/AuthContext';
import { whatsappOrdersAPI, istDate } from '../api/whatsappOrders';

const rupees = (n) => `₹${(Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const digits = (v, max) => String(v).replace(/\D/g, '').slice(0, max);
const errorText = (err, fallback) => err?.response?.data?.message || fallback;
const EMPTY_ADDRESS = { street: '', city: 'Karaikudi', state: 'Tamil Nadu', postalCode: '', landmark: '', alternatePhone: '' };
let nextKey = 1;

const input = 'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-green-500';
const Section = ({ icon: Icon, title, children, aside }) => (
  <section className="rounded-xl bg-white p-4 shadow-sm">
    <div className="mb-3 flex items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 font-semibold text-gray-800"><Icon size={18} className="text-green-600" /> {title}</h2>
      {aside}
    </div>
    {children}
  </section>
);
const Field = ({ label, children, hint }) => (
  <label className="block">
    <span className="mb-1 block text-xs font-medium text-gray-600">{label}</span>
    {children}
    {hint && <span className="mt-1 block text-[11px] text-gray-500">{hint}</span>}
  </label>
);

const WhatsAppOrders = () => {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const { id: editId } = useParams();
  const isEdit = Boolean(editId);

  // ---------- catalogue ----------
  const [catalog, setCatalog] = useState([]);
  const [addonGroups, setAddonGroups] = useState([]);
  const [slots, setSlots] = useState([]);

  // ---------- form ----------
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState(EMPTY_ADDRESS);
  const [items, setItems] = useState([]); // { key, product, variantId, quantity }
  const [addonQty, setAddonQty] = useState({});
  const [deliveryDate, setDeliveryDate] = useState(istDate(1));
  const [deliverySlotId, setDeliverySlotId] = useState('');
  const [payment, setPayment] = useState('cod');
  const [adminNote, setAdminNote] = useState('');
  const [sendConfirmation, setSendConfirmation] = useState(true);
  const [waiveDeliveryCharge, setWaiveDeliveryCharge] = useState(false);

  // ---------- status ----------
  const [lookup, setLookup] = useState(null); // { found, orderCount }
  const [search, setSearch] = useState('');
  const [quote, setQuote] = useState(null);
  const [quoteError, setQuoteError] = useState('');
  const [quoting, setQuoting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(null); // created/updated order info
  const [editOrder, setEditOrder] = useState(null);
  const [loadingOrder, setLoadingOrder] = useState(isEdit);
  const lookedUpPhone = useRef('');

  // Catalogue: products (with packs), add-ons that are ON, delivery time slots
  useEffect(() => {
    whatsappOrdersAPI.products().then(r => setCatalog((r.data.data || []).filter(p => p.status !== 'inactive'))).catch(() => setCatalog([]));
    whatsappOrdersAPI.addons().then(r => setAddonGroups(r.data.data || [])).catch(() => setAddonGroups([]));
    whatsappOrdersAPI.bookingConfig()
      .then(r => setSlots(r.data.data?.timeSlotsEnabled ? (r.data.data.slots || []).filter(s => s.isActive) : []))
      .catch(() => setSlots([]));
  }, []);

  // Edit: load the order into the form
  useEffect(() => {
    if (!isEdit) return;
    whatsappOrdersAPI.getOrder(editId)
      .then(r => {
        const o = r.data.order;
        setEditOrder(o);
        if (o.source !== 'whatsapp') {
          setError('Only WhatsApp orders can be edited here.');
          return;
        }
        const a = o.shippingAddress || {};
        lookedUpPhone.current = a.phone || '';
        setPhone(a.phone || '');
        setName(o.name || a.name || '');
        setEmail(a.email || '');
        setAddress({
          street: a.street || '', city: a.city || '', state: a.state || 'Tamil Nadu', postalCode: a.postalCode || '',
          landmark: a.landmark || '', alternatePhone: a.alternatePhone || ''
        });
        setItems((o.products || []).map(p => ({
          key: nextKey++, product: String(p.product?._id || p.product), variantId: p.variantId || '', quantity: p.quantity
        })));
        setAddonQty(Object.fromEntries((o.addons || []).map(x => [String(x.addon), x.quantity])));
        setDeliveryDate(o.deliveryDate || istDate(1));
        setDeliverySlotId(o.deliverySlot?.slotId || '');
        setPayment(o.paymentMethod === 'manual' ? 'paid' : 'cod');
        setAdminNote(o.adminNote || '');
        // An order saved with no delivery charge while one applies was waived by the admin
        setWaiveDeliveryCharge(!(o.shippingFee > 0));
      })
      .catch(err => setError(errorText(err, 'Could not load the order')))
      .finally(() => setLoadingOrder(false));
  }, [isEdit, editId]);

  // Phone typed → find the customer and fill name/last address (only empty fields)
  useEffect(() => {
    const p = digits(phone, 10);
    if (p.length !== 10 || p === lookedUpPhone.current) return undefined;
    const timer = setTimeout(() => {
      lookedUpPhone.current = p;
      whatsappOrdersAPI.lookupCustomer(p)
        .then(r => {
          const d = r.data;
          setLookup({ found: d.found, orderCount: d.orderCount || 0 });
          if (!d.found) return;
          setName(n => n || d.customer.name || '');
          setEmail(e => e || d.customer.email || '');
          if (d.lastAddress) setAddress(a => (a.street ? a : { ...a, ...d.lastAddress }));
        })
        .catch(() => setLookup(null));
    }, 300);
    return () => clearTimeout(timer);
  }, [phone]);

  const body = useMemo(() => ({
    customer: { phone, name, email },
    shippingAddress: address,
    items: items.map(i => ({ product: i.product, variantId: i.variantId, quantity: i.quantity })),
    addons: Object.entries(addonQty).filter(([, q]) => q > 0).map(([addon, quantity]) => ({ addon, quantity })),
    deliveryDate,
    deliverySlotId: deliverySlotId || undefined,
    payment,
    adminNote,
    sendConfirmation,
    waiveDeliveryCharge
  }), [phone, name, email, address, items, addonQty, deliveryDate, deliverySlotId, payment, adminNote, sendConfirmation, waiveDeliveryCharge]);

  const readyForQuote = digits(phone, 10).length === 10 && name.trim() && address.street.trim().length >= 5 &&
    address.city.trim() && digits(address.postalCode, 6).length === 6 && items.length > 0 && deliveryDate;

  // Server price check whenever the order changes (debounced)
  useEffect(() => {
    if (!readyForQuote) return undefined;
    const timer = setTimeout(() => {
      setQuoting(true);
      whatsappOrdersAPI.quote(body)
        .then(r => { setQuote(r.data); setQuoteError(''); })
        .catch(err => { setQuote(null); setQuoteError(errorText(err, 'Could not price this order')); })
        .finally(() => setQuoting(false));
    }, 450);
    return () => clearTimeout(timer);
  }, [body, readyForQuote]);

  // ---------- items ----------
  const productById = useMemo(() => new Map(catalog.map(p => [String(p._id), p])), [catalog]);
  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return catalog.filter(p => p.name.toLowerCase().includes(q)).slice(0, 8);
  }, [catalog, search]);

  const addProduct = (p) => {
    const packs = p.variants || [];
    const pack = packs.find(v => v.isDefault && v.stock > 0) || packs.find(v => v.stock > 0) || packs[0];
    setItems(list => [...list, { key: nextKey++, product: String(p._id), variantId: pack ? String(pack._id) : '', quantity: 1 }]);
    setSearch('');
  };
  const updateItem = (key, patch) => setItems(list => list.map(i => (i.key === key ? { ...i, ...patch } : i)));
  const removeItem = (key) => setItems(list => list.filter(i => i.key !== key));

  // ---------- submit ----------
  const submit = async () => {
    setError('');
    if (!readyForQuote) return setError('Please fill the phone, name, full address with pincode, and add at least one item.');
    setSaving(true);
    try {
      const r = isEdit ? await whatsappOrdersAPI.update(editId, body) : await whatsappOrdersAPI.create(body);
      setDone({ order: r.data.order, summary: r.data.summary, refundDue: r.data.refundDue });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(errorText(err, 'Could not save the order'));
    } finally {
      setSaving(false);
    }
  };

  const resetForm = () => {
    lookedUpPhone.current = '';
    setPhone(''); setName(''); setEmail(''); setAddress(EMPTY_ADDRESS); setItems([]); setAddonQty({});
    setDeliveryDate(istDate(1)); setDeliverySlotId(''); setPayment('cod'); setAdminNote(''); setSendConfirmation(true); setWaiveDeliveryCharge(false);
    setLookup(null); setQuote(null); setQuoteError(''); setDone(null); setError('');
  };

  const locked = editOrder && (['cancelled', 'delivered'].includes(editOrder.orderStatus) || ['picked_up', 'delivered'].includes(editOrder.deliveryStatus));
  const totals = quote?.totals;

  return (
    <div className="flex min-h-screen bg-gray-50">
      <Sidebar />
      <div className="w-full min-w-0 flex-1">
        <header className="bg-white shadow">
          <div className="flex items-center justify-between px-4 py-3">
            <h1 className="flex items-center gap-2 text-xl font-bold text-gray-800">
              <MessageCircle className="text-green-600" /> {isEdit ? `Edit WhatsApp order ${editOrder?.orderId ? `#${editOrder.orderId}` : ''}` : 'New WhatsApp order'}
            </h1>
            <button onClick={logout} className="flex items-center rounded-lg bg-gradient-to-r from-red-500 to-red-600 px-4 py-2 text-white hover:from-red-600 hover:to-red-700">
              <span className="mr-2 hidden sm:inline">Logout</span><FaSignOutAlt />
            </button>
          </div>
        </header>

        <main className="p-4 sm:p-6">
          {done ? (
            <div className="mx-auto max-w-xl rounded-xl bg-white p-6 text-center shadow-sm">
              <CheckCircle2 className="mx-auto mb-3 text-green-600" size={48} />
              <h2 className="text-xl font-semibold text-gray-800">
                {isEdit ? 'Order updated' : 'WhatsApp order created'} · #{done.order.orderId}
              </h2>
              <p className="mt-1 text-gray-600">Total {rupees(done.order.finalAmount)} · {done.order.paymentMethod === 'manual' ? 'Paid (UPI)' : 'Cash on delivery'}</p>
              {done.summary && <p className="mt-2 rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-700">Changes: {done.summary}</p>}
              {done.refundDue > 0 && (
                <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
                  The customer paid {rupees(done.refundDue)} more than the new total. Please send that back to them by UPI.
                </p>
              )}
              <p className="mt-3 text-sm text-gray-500">It is now in the Orders page — assign a delivery partner there as usual.</p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <Link to="/orders" className="rounded-lg bg-gray-800 px-4 py-2 text-sm font-semibold text-white">Go to Orders</Link>
                {isEdit
                  ? <button onClick={() => setDone(null)} className="rounded-lg border px-4 py-2 text-sm">Keep editing</button>
                  : <button onClick={resetForm} className="rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white">New WhatsApp order</button>}
              </div>
            </div>
          ) : loadingOrder ? (
            <p className="p-8 text-center text-gray-500">Loading order…</p>
          ) : (
            <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
              <div className="space-y-4">
                {locked && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                    This order was already picked up, delivered or cancelled, so it can no longer be edited.
                  </div>
                )}
                {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

                {/* 1. Customer */}
                <Section icon={User} title="1. Customer" aside={lookup && (
                  <span className={`rounded-full px-2 py-0.5 text-xs ${lookup.found ? 'bg-green-100 text-green-800' : 'bg-blue-100 text-blue-800'}`}>
                    {lookup.found ? `Existing customer · ${lookup.orderCount} order${lookup.orderCount === 1 ? '' : 's'}` : 'New customer'}
                  </span>
                )}>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Field label="WhatsApp phone *" hint="Past customers fill in automatically">
                      <input value={phone} onChange={e => setPhone(digits(e.target.value, 12))} inputMode="tel" placeholder="9876543210" className={input} />
                    </Field>
                    <Field label="Name *"><input value={name} onChange={e => setName(e.target.value)} className={input} /></Field>
                    <Field label="Email (optional)"><input value={email} onChange={e => setEmail(e.target.value)} type="email" className={input} /></Field>
                  </div>
                </Section>

                {/* 2. Address */}
                <Section icon={MapPin} title="2. Delivery address">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <Field label="Door no., street and area *">
                        <input value={address.street} onChange={e => setAddress(a => ({ ...a, street: e.target.value }))} placeholder="12 Main Street, Sekkalai" className={input} />
                      </Field>
                    </div>
                    <Field label="City / town *"><input value={address.city} onChange={e => setAddress(a => ({ ...a, city: e.target.value }))} className={input} /></Field>
                    <Field label="Pincode *">
                      <input value={address.postalCode} onChange={e => setAddress(a => ({ ...a, postalCode: digits(e.target.value, 6) }))} inputMode="numeric" placeholder="630001" className={input} />
                    </Field>
                    <Field label="Landmark (optional)"><input value={address.landmark} onChange={e => setAddress(a => ({ ...a, landmark: e.target.value }))} placeholder="Near Anjaneyar Kovil" className={input} /></Field>
                    <Field label="Alternate phone (optional)"><input value={address.alternatePhone} onChange={e => setAddress(a => ({ ...a, alternatePhone: e.target.value }))} className={input} /></Field>
                  </div>
                </Section>

                {/* 3. Items */}
                <Section icon={Package} title="3. Fish and products">
                  <div className="relative mb-3">
                    <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search fish to add, e.g. Seer" className={`${input} pl-9`} />
                    {matches.length > 0 && (
                      <ul className="absolute z-10 mt-1 max-h-72 w-full overflow-auto rounded-lg border bg-white shadow-lg">
                        {matches.map(p => (
                          <li key={p._id}>
                            <button type="button" onClick={() => addProduct(p)} className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-green-50">
                              <span>{p.name}</span>
                              <span className="text-xs text-gray-500">{(p.variants || []).length} pack{(p.variants || []).length === 1 ? '' : 's'} · from {rupees(p.basePrice)}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {items.length === 0 ? (
                    <p className="rounded-lg bg-gray-50 p-4 text-center text-sm text-gray-500">Search above and click a fish to add it.</p>
                  ) : (
                    <ul className="divide-y">
                      {items.map((item, index) => {
                        const p = productById.get(item.product);
                        const priced = quote?.products?.[index];
                        return (
                          <li key={item.key} className="flex flex-wrap items-center gap-2 py-2">
                            <span className="min-w-[140px] flex-1 text-sm font-medium text-gray-800">{p?.name || priced?.name || 'Product'}</span>
                            {p?.variants?.length > 0 && (
                              <select value={item.variantId} onChange={e => updateItem(item.key, { variantId: e.target.value })} className="rounded-lg border border-gray-300 px-2 py-1.5 text-sm">
                                {p.variants.map(v => (
                                  <option key={v._id} value={v._id} disabled={v.stock <= 0 && String(v._id) !== item.variantId}>
                                    {v.variantName}{v.stock <= 0 ? ' (sold out)' : ` · ${v.stock} left`}
                                  </option>
                                ))}
                              </select>
                            )}
                            <div className="flex items-center rounded-lg border border-gray-300">
                              <button type="button" onClick={() => updateItem(item.key, { quantity: Math.max(1, item.quantity - 1) })} className="p-1.5 text-gray-600" aria-label="Less"><Minus size={14} /></button>
                              <input value={item.quantity} onChange={e => updateItem(item.key, { quantity: Math.max(1, parseInt(digits(e.target.value, 3), 10) || 1) })} className="w-10 text-center text-sm outline-none" aria-label="Quantity" />
                              <button type="button" onClick={() => updateItem(item.key, { quantity: item.quantity + 1 })} className="p-1.5 text-gray-600" aria-label="More"><Plus size={14} /></button>
                            </div>
                            <span className="w-20 text-right text-sm font-semibold text-gray-800">{priced ? rupees(priced.price * priced.quantity) : '—'}</span>
                            <button type="button" onClick={() => removeItem(item.key)} className="rounded p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600" aria-label="Remove"><Trash2 size={15} /></button>
                          </li>
                        );
                      })}
                    </ul>
                  )}

                  {addonGroups.length > 0 && (
                    <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50/60 p-3">
                      <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-amber-900"><CookingPot size={16} /> Masala add-ons (optional)</p>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {addonGroups.flatMap(g => g.addons).map(a => {
                          const q = addonQty[a._id] || 0;
                          return (
                            <div key={a._id} className="flex items-center justify-between rounded-lg bg-white px-3 py-1.5 text-sm ring-1 ring-amber-100">
                              <span>{a.name} <span className="text-gray-500">· {rupees(a.price)}</span></span>
                              <div className="flex items-center gap-1">
                                <button type="button" disabled={q === 0} onClick={() => setAddonQty(m => ({ ...m, [a._id]: q - 1 }))} className="rounded p-1 text-gray-600 disabled:opacity-30" aria-label="Less"><Minus size={14} /></button>
                                <span className="w-5 text-center font-semibold">{q}</span>
                                <button type="button" disabled={q >= a.stock} onClick={() => setAddonQty(m => ({ ...m, [a._id]: q + 1 }))} className="rounded p-1 text-gray-600 disabled:opacity-30" aria-label="More"><Plus size={14} /></button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </Section>

                {/* 4. Delivery & payment */}
                <Section icon={CalendarDays} title="4. Delivery and payment">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Field label="Delivery date *" hint="You can book after the cutoff time for WhatsApp orders">
                      <input type="date" min={istDate(0)} value={deliveryDate} onChange={e => setDeliveryDate(e.target.value)} className={input} />
                    </Field>
                    {slots.length > 0 && (
                      <Field label="Time slot">
                        <select value={deliverySlotId} onChange={e => setDeliverySlotId(e.target.value)} className={input}>
                          {slots.map(s => <option key={s.slotId} value={s.slotId}>{s.label}</option>)}
                        </select>
                      </Field>
                    )}
                    <Field label="Payment *">
                      <select value={payment} onChange={e => setPayment(e.target.value)} className={input}>
                        <option value="cod">Cash on delivery</option>
                        <option value="paid">Already paid (UPI / GPay)</option>
                      </select>
                    </Field>
                  </div>
                  <div className="mt-3">
                    <Field label="Note for the team (optional)">
                      <input value={adminNote} onChange={e => setAdminNote(e.target.value)} maxLength={500} placeholder="e.g. Clean and cut into curry pieces" className={input} />
                    </Field>
                  </div>
                  <label className="mt-3 flex items-center gap-2 text-sm text-gray-700">
                    <input type="checkbox" checked={waiveDeliveryCharge} onChange={e => setWaiveDeliveryCharge(e.target.checked)} className="h-4 w-4 rounded border-gray-300 text-green-600" />
                    Free delivery for this order (no delivery charge)
                  </label>
                  {!isEdit && (
                    <label className="mt-3 flex items-center gap-2 text-sm text-gray-700">
                      <input type="checkbox" checked={sendConfirmation} onChange={e => setSendConfirmation(e.target.checked)} className="h-4 w-4 rounded border-gray-300 text-green-600" />
                      Send the customer the order confirmation SMS{email ? ' and email' : ''}
                    </label>
                  )}
                </Section>
              </div>

              {/* Bill */}
              <aside className="lg:sticky lg:top-4 lg:self-start">
                <div className="rounded-xl bg-white p-4 shadow-sm">
                  <h2 className="mb-3 flex items-center justify-between font-semibold text-gray-800">
                    Bill {quoting && <Loader2 size={16} className="animate-spin text-gray-400" />}
                  </h2>
                  {quote?.location && <p className="mb-2 text-xs text-gray-500">📍 {quote.location.name} prices</p>}
                  {!readyForQuote ? (
                    <p className="text-sm text-gray-500">Fill the customer, address with pincode and at least one item to see the bill.</p>
                  ) : quoteError ? (
                    <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{quoteError}</p>
                  ) : totals ? (
                    <div className="space-y-1 text-sm">
                      {quote.products.map((l, i) => (
                        <div key={i} className="flex justify-between gap-2">
                          <span className="text-gray-700">{l.name}{l.variantName ? ` ${l.variantName}` : ''} × {l.quantity}</span>
                          <span>{rupees(l.price * l.quantity)}</span>
                        </div>
                      ))}
                      {quote.addons.map((l, i) => (
                        <div key={`a${i}`} className="flex justify-between gap-2 text-amber-900">
                          <span>🍳 {l.name} × {l.quantity}</span><span>{rupees(l.price * l.quantity)}</span>
                        </div>
                      ))}
                      {totals.taxAmount > 0 && <div className="flex justify-between text-gray-600"><span>Tax</span><span>{rupees(totals.taxAmount)}</span></div>}
                      <div className="flex justify-between text-gray-600">
                        <span>Delivery</span><span>{totals.shippingFee > 0 ? rupees(totals.shippingFee) : 'FREE'}</span>
                      </div>
                      <div className="mt-2 flex justify-between border-t pt-2 text-base font-bold text-gray-900">
                        <span>Total</span><span>{rupees(totals.finalAmount)}</span>
                      </div>
                      <p className="pt-1 text-xs text-gray-500">{payment === 'paid' ? 'Marked as paid (UPI)' : 'Cash to collect on delivery'}</p>
                    </div>
                  ) : (
                    <p className="text-sm text-gray-500">Calculating…</p>
                  )}

                  <button
                    onClick={submit}
                    disabled={saving || locked || !readyForQuote || Boolean(quoteError)}
                    className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-green-600 py-2.5 font-semibold text-white hover:bg-green-700 disabled:opacity-50"
                  >
                    {saving && <Loader2 size={16} className="animate-spin" />}
                    {isEdit ? 'Save changes' : 'Create order'}
                  </button>
                  {isEdit && <button onClick={() => navigate('/orders')} className="mt-2 w-full rounded-lg border py-2 text-sm text-gray-700">Back to Orders</button>}
                  <p className="mt-3 text-[11px] text-gray-500">
                    Prices come from the shop's price list{quote?.location ? ' for this location' : ''} — they can't be typed by hand.
                  </p>
                </div>

                {isEdit && editOrder?.editHistory?.length > 0 && (
                  <div className="mt-4 rounded-xl bg-white p-4 text-xs shadow-sm">
                    <p className="mb-2 font-semibold text-gray-700">Edit history</p>
                    <ul className="space-y-1.5 text-gray-600">
                      {editOrder.editHistory.slice().reverse().map((h, i) => (
                        <li key={i}><span className="text-gray-400">{new Date(h.at).toLocaleString('en-IN')}:</span> {h.summary}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </aside>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};

export default WhatsAppOrders;
