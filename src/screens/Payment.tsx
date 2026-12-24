import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { cameraPrice } from '../utils/packagePricing';
import { packageLabel, submitOrder, type OrderItem } from '../services/orderService';
import { isSupabaseMode } from '../utils/env';
import type { PaymentSettings } from '../services/adminService';
import logo from '../assets/madetogetherlogo-transparent.png';
import './Packages.css';

const tiers = [
  ['Up to 150', '₱199'],
  ['151–250', '₱249'],
  ['251–500', '₱399'],
  ['501–1,000', '₱599'],
  ['1,001–1,500', '₱799'],
  ['1,501–2,000', '₱999'],
];
const apiBase = import.meta.env.VITE_API_BASE_URL ?? '';
const website: OrderItem = { package_type: 'website', guest_limit: 1, photo_limit: 1 };
const bundle: OrderItem = { package_type: 'bundle', guest_limit: 30, photo_limit: 20 };
const samePackage = (a: OrderItem, b: OrderItem) => a.package_type === b.package_type && a.guest_limit === b.guest_limit && a.photo_limit === b.photo_limit;
const cartKey = 'madetogether-package-cart';

function itemPrice(item: OrderItem): number {
  if (item.package_type === 'website') return 299;
  if (item.package_type === 'bundle') return 499;
  const price = cameraPrice(item.guest_limit, item.photo_limit);
  if (price === null) throw new Error('Invalid camera package capacity');
  return price;
}

function readCart(): OrderItem[] {
  try {
    const saved = sessionStorage.getItem(cartKey);
    if (!saved) return [];
    const items: unknown = JSON.parse(saved);
    if (!Array.isArray(items) || items.length > 20 || !items.every(item => {
      if (!item || typeof item !== 'object') return false;
      const { package_type: type, guest_limit: guests, photo_limit: photos } = item;
      if (type === 'website') return guests === 1 && photos === 1;
      if (type === 'bundle') return guests === 30 && photos === 20;
      return type === 'camera' && typeof guests === 'number' && typeof photos === 'number' && cameraPrice(guests, photos) !== null;
    })) throw new Error('Invalid saved package selection');
    return items;
  } catch (error) {
    console.error('Could not restore the package selection:', error);
    return [];
  }
}

function Quantity({ label, count, onChange, disabled, atLimit }: { label: string; count: number; onChange: (change: number) => void; disabled: boolean; atLimit: boolean }) {
  return <div className="package-quantity">
    <button type="button" aria-label={`Decrease ${label}`} disabled={disabled || count === 0} onClick={() => onChange(-1)}>−</button>
    <span aria-label={`${label} quantity`}>{count}</span>
    <button type="button" aria-label={`Increase ${label}`} disabled={disabled || atLimit} onClick={() => onChange(1)}>+</button>
  </div>;
}

export default function Payment() {
  const [guests, setGuests] = useState('30');
  const [photos, setPhotos] = useState('20');
  const [payment, setPayment] = useState<PaymentSettings | null>(null);
  const [paymentError, setPaymentError] = useState(false);
  const [cart, setCart] = useState<OrderItem[]>(readCart);
  const [customer, setCustomer] = useState({ customer_name: '', address: '', email: '', phone: '', facebook: '', payment_method: '' });
  const [submitting, setSubmitting] = useState(false);
  const [orderError, setOrderError] = useState('');
  const [hasPendingReference, setHasPendingReference] = useState(false);
  const [completed, setCompleted] = useState<{ id: string; total_php: number } | null>(null);
  const requestId = useRef<string | null>(null);
  const submittingRef = useRef(false);
  useEffect(() => {
    try { sessionStorage.setItem(cartKey, JSON.stringify(cart)); }
    catch (error) { console.error('Could not save the package selection:', error); }
  }, [cart]);
  useEffect(() => {
    let active = true;
    fetch(`${apiBase}/api/payment-settings`)
      .then(response => {
        if (!response.ok) throw new Error('Could not load payment details');
        return response.json() as Promise<PaymentSettings>;
      })
      .then(settings => { if (active) setPayment(settings); })
      .catch(error => {
        console.error('Could not load payment details:', error);
        if (active) setPaymentError(true);
      });
    return () => { active = false; };
  }, []);
  const guestCount = Number(guests);
  const photoCount = Number(photos);
  const valid = Number.isSafeInteger(guestCount) && Number.isSafeInteger(photoCount) &&
    guestCount >= 1 && photoCount >= 1;
  const capacity = valid ? guestCount * photoCount : null;
  const price = valid ? cameraPrice(guestCount, photoCount) : null;
  const changeQuantity = (item: OrderItem, change: number) => {
    if (change > 0 && cart.length >= 20) { setOrderError('An order can contain up to 20 packages.'); return; }
    setOrderError('');
    setCart(current => {
      if (change > 0) return current.length < 20 ? [...current, item] : current;
      const index = current.findIndex(existing => samePackage(existing, item));
      return index < 0 ? current : current.filter((_, itemIndex) => itemIndex !== index);
    });
  };
  const quantity = (item: OrderItem) => cart.filter(existing => samePackage(existing, item)).length;
  const groups = cart.reduce<Array<{ item: OrderItem; count: number }>>((result, item) => {
    const existing = result.find(group => samePackage(group.item, item));
    if (existing) existing.count += 1;
    else result.push({ item, count: 1 });
    return result;
  }, []);
  const cartTotal = cart.reduce((total, item) => total + itemPrice(item), 0);
  const setField = (field: keyof typeof customer, value: string) => setCustomer(current => ({ ...current, [field]: value }));
  const placeOrder = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current || !cart.length) return;
    submittingRef.current = true;
    setSubmitting(true);
    setOrderError('');
    try {
      requestId.current ??= sessionStorage.getItem('madetogether-order-reference') ?? crypto.randomUUID();
      sessionStorage.setItem('madetogether-order-reference', requestId.current);
      setCompleted(await submitOrder({ request_id: requestId.current, ...customer, items: cart }));
      sessionStorage.removeItem('madetogether-order-reference');
      sessionStorage.removeItem(cartKey);
      requestId.current = null;
      setHasPendingReference(false);
    }
    catch (error) {
      setHasPendingReference(Boolean(requestId.current));
      setOrderError(`${error instanceof Error ? error.message : 'Could not submit the order.'}${requestId.current ? ` If you are unsure whether it was received, contact us with reference ${requestId.current}.` : ''}`);
    }
    finally { submittingRef.current = false; setSubmitting(false); }
  };

  return <main className="packages-page">
    <header className="packages-header">
      <Link to="/host/login" aria-label="Made Together host login"><img src={logo} alt="Made Together" /></Link>
      <nav><Link to="/host/packages">View packages</Link><a href="#checkout">Order ({cart.length})</a></nav>
    </header>
    <section className="packages-intro">
      <p className="packages-eyebrow">MADE FOR YOUR MOMENTS</p>
      <h1>Choose your packages.</h1>
      <p>Adjust quantities for each celebration, then enter your details below.</p>
      <p className="packages-notice">Each package creates one event. Up to 20 packages per order.</p>
    </section>
    <section className="packages-grid" aria-label="Packages">
      <article className="package-card">
        <h2>Digital Wedding Website</h2>
        <p className="package-price">₱299 <span>one-time</span></p>
        <ul><li>Website builder and themes</li><li>Photo gallery</li><li>Event details and maps</li><li>RSVP and invitation management</li><li>Seating and party games</li></ul>
        <p className="quantity-label">Quantity</p>
        <Quantity label="Digital Wedding Website" count={quantity(website)} onChange={change => changeQuantity(website, change)} disabled={submitting || Boolean(completed)} atLimit={cart.length >= 20} />
      </article>
      <article className="package-card">
        <h2>Disposable Camera Only</h2>
        <p className="package-price"><span>From </span>₱199</p>
        <p>Based on capacity</p>
        <ul><li>Digital disposable camera</li><li>Guest photo uploads</li><li>Shared event gallery</li><li>Downloadable memories</li></ul>
        <a href="#camera-calculator">Calculate camera price</a>
      </article>
      <article className="package-card package-featured">
        <span className="package-badge">Best value</span>
        <h2>Complete Wedding Bundle</h2>
        <p className="package-price">₱499 <span>one-time</span></p>
        <ul><li>Everything in Wedding Website</li><li>Everything in Disposable Camera</li><li>Guest management</li><li>Seating arrangement</li><li>Party raffle games</li></ul>
        <p>Includes 30 guests × 20 photos each.</p>
        <p className="quantity-label">Quantity</p>
        <Quantity label="Complete Wedding Bundle" count={quantity(bundle)} onChange={change => changeQuantity(bundle, change)} disabled={submitting || Boolean(completed)} atLimit={cart.length >= 20} />
      </article>
    </section>
    <p className="packages-cart-summary" role="status">{cart.length} {cart.length === 1 ? 'package' : 'packages'} added. <a href="#checkout">View your order</a></p>
    <section className="camera-calculator" id="camera-calculator">
      <div>
        <p className="packages-eyebrow">FIND YOUR FIT</p>
        <h2>Disposable camera calculator</h2>
        <p>Total photo capacity is guests × photos per guest. Choose the combination that works for your celebration.</p>
        <div className="calculator-inputs">
          <label>Guests<input type="number" min="1" step="1" disabled={submitting || Boolean(completed)} value={guests} onChange={event => setGuests(event.target.value)} /></label>
          <label>Photos per guest<input type="number" min="1" step="1" disabled={submitting || Boolean(completed)} value={photos} onChange={event => setPhotos(event.target.value)} /></label>
        </div>
        <div className="calculator-result" aria-live="polite">
          {!valid ? 'Enter a whole number greater than zero for each field.'
            : price === null ? 'For more than 2,000 photos, contact us for a custom quote.'
              : <><span>{capacity?.toLocaleString('en-PH')} total photos</span><strong>₱{price.toLocaleString('en-PH')}</strong></>}
        </div>
        <button className="package-add-camera" type="button" disabled={price === null || cart.length >= 20 || submitting || Boolean(completed)} onClick={() => changeQuantity({ package_type: 'camera', guest_limit: guestCount, photo_limit: photoCount }, 1)}>Add this camera package</button>
        <p>Add different camera capacities separately. Adjust quantities in your order below.</p>
      </div>
      <div className="pricing-table-wrap">
        <h3>Camera-only pricing</h3>
        <table><thead><tr><th scope="col">Total photo capacity</th><th scope="col">Price</th></tr></thead>
          <tbody>{tiers.map(([range, amount]) => <tr key={range}><td>{range}</td><td>{amount}</td></tr>)}</tbody>
        </table>
      </div>
    </section>
    <section className="package-checkout" id="checkout">
      <aside className="package-order-summary" aria-labelledby="order-summary-title">
        <p className="packages-eyebrow">YOUR SELECTION</p>
        <h2 id="order-summary-title">Your order</h2>
        {cart.length === 0 ? <p>Add a package to get started.</p> : <ul>{groups.map(({ item, count }) => {
          const label = `${packageLabel(item.package_type)}${item.package_type === 'camera' ? ` (${item.guest_limit} guests × ${item.photo_limit} photos)` : ''}`;
          const unitPrice = itemPrice(item);
          return <li key={`${item.package_type}-${item.guest_limit}-${item.photo_limit}`}><span>{label}<small className="package-line-price">₱{unitPrice.toLocaleString('en-PH')} each · ₱{(unitPrice * count).toLocaleString('en-PH')}</small></span><Quantity label={label} count={count} onChange={change => changeQuantity(item, change)} disabled={submitting || Boolean(completed)} atLimit={cart.length >= 20} /></li>;
        })}</ul>}
        <p className="package-order-total"><span>Total</span><strong>₱{(completed?.total_php ?? cartTotal).toLocaleString('en-PH')}</strong></p>
        <p className="package-order-note">Each package creates one event.</p>
      </aside>
      <div className="package-checkout-details">
      <p className="packages-eyebrow">CHECKOUT</p>
      <h2>{completed ? 'Order received' : 'Your details'}</h2>
      {completed ? <div role="status"><p>Order reference: <strong>{completed.id}</strong></p><p>Total: ₱{completed.total_php.toLocaleString('en-PH')}. Your order is unpaid until we confirm your payment. Send proof using the contact details below and include your order reference.</p><button className="package-add-camera" type="button" onClick={() => { setCompleted(null); setCart([]); setCustomer(current => ({ ...current, payment_method: '' })); }}>Start another order</button></div> : <>
        <form onSubmit={placeOrder}>
          <fieldset disabled={submitting}>
          <label>Full name<input required maxLength={255} value={customer.customer_name} onChange={event => setField('customer_name', event.target.value)} /></label>
          <label>Address<textarea required maxLength={2000} value={customer.address} onChange={event => setField('address', event.target.value)} /></label>
          <label>Email<input type="email" required maxLength={255} value={customer.email} onChange={event => setField('email', event.target.value)} /></label>
          <label>Mobile number<input type="tel" required maxLength={50} value={customer.phone} onChange={event => setField('phone', event.target.value)} /></label>
          <label>Facebook account (optional)<input maxLength={2048} value={customer.facebook} onChange={event => setField('facebook', event.target.value)} /></label>
          <label>Payment method<select required value={customer.payment_method} onChange={event => setField('payment_method', event.target.value)}>
            <option value="">Select a payment method</option>
            {payment && (payment.gcash_details || payment.has_gcash_qr) && <option value="gcash">GCash</option>}
            {payment && (payment.maya_details || payment.has_maya_qr) && <option value="maya">Maya</option>}
            {payment?.bank_details && <option value="bank">Bank transfer</option>}
          </select></label>
          {payment && !payment.proof_email && !payment.proof_facebook && <p>Payment contact details are not configured. Please try again later.</p>}
          {isSupabaseMode() && <p>Ordering requires the server data provider. Please contact us to order.</p>}
          <button type="submit" disabled={!cart.length || submitting || !payment || isSupabaseMode() || (!payment.proof_email && !payment.proof_facebook)}>{submitting ? 'Submitting...' : 'Place order'}</button>
          </fieldset>
        </form>
      </>}
      {orderError && <p role="alert">{orderError}</p>}
      {orderError && hasPendingReference && <button type="button" onClick={() => {
        if (window.confirm('Only start a new order if you have confirmed the previous order was not received. Continue?')) {
          sessionStorage.removeItem('madetogether-order-reference');
          requestId.current = null;
          setHasPendingReference(false);
          setOrderError('');
        }
      }}>Start a new order instead</button>}
      </div>
    </section>
    <section className="package-payment" onCopy={event => event.stopPropagation()}>
      <p className="packages-eyebrow">MANUAL PAYMENT</p>
      <h2>Payment and proof of purchase</h2>
      <p>After we confirm the payment in our account, we will send your host code to the email address or Facebook account you provide. Please send your proof of payment to our email or Facebook page.</p>
      {paymentError && <p role="alert">Payment details could not be loaded. Please try again later.</p>}
      {!payment && !paymentError && <p role="status">Loading payment details...</p>}
      {payment && <>
        <div className="package-contact">
          {payment.proof_email && <p>Email: <a href={`mailto:${payment.proof_email}`}>{payment.proof_email}</a></p>}
          {payment.proof_facebook && <p><a href={payment.proof_facebook} target="_blank" rel="noopener noreferrer">Contact us on Facebook</a></p>}
          {!payment.proof_email && !payment.proof_facebook && <p>Contact details have not been configured yet.</p>}
        </div>
        <div className="package-payment-methods">
          {(['gcash', 'maya'] as const).map(type => {
            const details = payment[`${type}_details`];
            const hasQr = payment[type === 'gcash' ? 'has_gcash_qr' : 'has_maya_qr'];
            if (!details && !hasQr) return null;
            return <article key={type}>
              <h3>{type === 'gcash' ? 'GCash' : 'Maya'}</h3>
              {hasQr && <img src={`${apiBase}/api/payment-settings/qr/${type}?v=${encodeURIComponent(payment.updated_at)}`} alt={`${type} payment QR`} />}
              {details && <p>{details}</p>}
            </article>;
          })}
          {payment.bank_details && <article><h3>Bank transfer</h3><p>{payment.bank_details}</p></article>}
        </div>
      </>}
    </section>
  </main>;
}
