import { useEffect, useRef, useState } from 'react';
import { getAdminOrders, updateAdminOrder, type AdminOrder, type OrderSort, type SortDirection } from '../services/adminService';
import { packageLabel } from '../services/orderService';
import Modal from './Modal';
import './AdminOrders.css';

const columns: Array<{ key: OrderSort; label: string }> = [
  { key: 'date', label: 'Date' },
  { key: 'customer', label: 'Customer' },
  { key: 'total', label: 'Total' },
  { key: 'payment', label: 'Payment' },
  { key: 'status', label: 'Approval' },
];

export default function AdminOrders({ onError }: { onError: (error: unknown) => void }) {
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [sort, setSort] = useState<OrderSort>('date');
  const [direction, setDirection] = useState<SortDirection>('desc');
  const [selected, setSelected] = useState<AdminOrder | null>(null);
  const [confirmApproval, setConfirmApproval] = useState(false);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [actionError, setActionError] = useState('');
  const modalRef = useRef<HTMLDivElement>(null);
  const selectedId = selected?.id;
  useEffect(() => {
    let active = true;
    getAdminOrders(page, sort, direction).then(result => {
      if (active) { setOrders(result.orders); setTotal(result.total); }
    }).catch(error => { if (active) onError(error); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [onError, page, sort, direction]);
  useEffect(() => { if (selectedId) modalRef.current?.focus(); }, [confirmApproval, selectedId]);
  const changeSort = (key: OrderSort) => {
    setLoading(true);
    setPage(1);
    setDirection(key === sort && direction === 'asc' ? 'desc' : 'asc');
    setSort(key);
  };
  const update = async (order: AdminOrder, changes: { payment_status?: 'unpaid' | 'paid'; approve?: true }) => {
    setBusy(order.id);
    setMessage('');
    setActionError('');
    let saved = false;
    try {
      const updated = await updateAdminOrder(order.id, changes);
      saved = true;
      setSelected(current => current?.id === order.id ? {
        ...current,
        payment_status: changes.payment_status ?? current.payment_status,
        status: changes.approve ? 'approved' : current.status,
        host_code: updated.host_code ?? current.host_code,
      } : current);
      setConfirmApproval(false);
      setMessage(changes.approve ? 'Order approved. Share the host code with the customer manually.' : 'Payment status updated.');
      const result = await getAdminOrders(page, sort, direction);
      setOrders(result.orders);
      setTotal(result.total);
    } catch (error) {
      const description = error instanceof Error ? error.message : 'Please try again.';
      setActionError(saved ? `Order updated, but the list could not be refreshed: ${description}` : description);
      onError(error);
    }
    finally { setBusy(''); }
  };
  const totalPages = Math.max(1, Math.ceil(total / 20));
  const pages = Array.from(new Set([1, page - 1, page, page + 1, totalPages].filter(number => number >= 1 && number <= totalPages))).sort((a, b) => a - b);
  const closeModal = () => { if (!busy) { setSelected(null); setConfirmApproval(false); setActionError(''); } };
  return <section className="admin-orders">
    <header className="admin-toolbar"><div><p className="admin-eyebrow">Purchases</p><h2>Orders</h2></div></header>
    <p>Verify payments manually. Approving an order creates one host code for all its packages.</p>
    {message && <p role="status">{message}</p>}
    {loading ? <p role="status">Loading orders...</p> : orders.length === 0 ? <p>No orders yet.</p> : <>
      <p className="admin-orders-count">{total} {total === 1 ? 'order' : 'orders'} · Select a column to sort</p>
      <div className="admin-table-wrap">
        <table className="admin-events-table">
          <thead><tr>{columns.map(column => <th key={column.key} scope="col" aria-sort={sort === column.key ? (direction === 'asc' ? 'ascending' : 'descending') : undefined}>
            <button type="button" disabled={Boolean(busy)} onClick={() => changeSort(column.key)}>{column.label} {sort === column.key ? (direction === 'asc' ? '↑' : '↓') : '↕'}</button>
          </th>)}<th scope="col">Packages</th><th scope="col"><span className="admin-orders-sr-only">Details</span></th></tr></thead>
          <tbody>{orders.map(order => <tr key={order.id} onClick={() => setSelected(order)}>
              <td>{new Date(order.created_at).toLocaleDateString()}</td>
              <td><strong>{order.customer_name}</strong><span className="admin-order-email">{order.email}</span></td>
              <td>₱{order.total_php.toLocaleString('en-PH')}</td>
              <td><span className={`admin-payment ${order.payment_status}`}>{order.payment_status}</span><span className="admin-order-email">{order.payment_method.toUpperCase()}</span></td>
              <td><span className={`admin-status ${order.status === 'approved' ? 'active' : 'inactive'}`}>{order.status}</span></td>
              <td>{order.items.length}</td>
              <td><button className="admin-table-action" type="button" aria-label={`View order for ${order.customer_name}`} onClick={event => { event.stopPropagation(); setSelected(order); }}>Details</button></td>
            </tr>)}</tbody>
        </table>
      </div>
    </>}
    <div className="admin-pagination"><span>Page {page} of {totalPages}</span><div>{pages.map((number, index) => <span key={number}>{index > 0 && number - pages[index - 1] > 1 && <i>...</i>}<button type="button" className={number === page ? 'active' : ''} aria-current={number === page ? 'page' : undefined} disabled={loading || Boolean(busy)} onClick={() => { if (number !== page) { setLoading(true); setPage(number); } }}>{number}</button></span>)}</div></div>
    <Modal isOpen={Boolean(selected)} onClose={closeModal} className={`admin-modal ${confirmApproval ? '' : 'admin-event-modal admin-order-modal'}`} ariaLabel={confirmApproval ? 'Approve order' : 'Order details'} contentRef={modalRef}>
      {selected && (confirmApproval ? <>
        <h2>Approve this order?</h2>
        <p>This order is {selected.payment_status}. Approval creates one host code for all its packages.</p>
        {actionError && <p role="alert">{actionError}</p>}
        <div className="admin-modal-actions"><button type="button" className="admin-modal-secondary" disabled={Boolean(busy)} onClick={() => setConfirmApproval(false)}>Cancel</button><button type="button" disabled={Boolean(busy)} onClick={() => void update(selected, { approve: true })}>{busy ? 'Approving...' : 'Approve order'}</button></div>
      </> : <>
        <div className="admin-detail-heading"><div><p className="admin-eyebrow">Order details</p><h2>{selected.customer_name}</h2><span>Order {selected.id}</span></div><button type="button" aria-label="Close order details" disabled={Boolean(busy)} onClick={closeModal}>&times;</button></div>
        <div className="admin-detail-grid"><div><span>Total</span><strong>₱{selected.total_php.toLocaleString('en-PH')}</strong></div><div><span>Payment</span><strong>{selected.payment_status} · {selected.payment_method.toUpperCase()}</strong></div><div><span>Approval</span><strong>{selected.status}</strong></div></div>
        <div className="admin-order-details"><h3>Customer details</h3><p>{selected.address}<br />{selected.email} · {selected.phone}{selected.facebook && <> · Facebook: {selected.facebook}</>}</p>
          {selected.host_code && <p>Host code: <strong>{selected.host_code}</strong> — share manually after confirming payment.</p>}
          <h3>Packages</h3><ul>{selected.items.map(item => <li key={item.id}>{packageLabel(item.package_type)}{item.package_type === 'camera' ? ` (${item.guest_limit} guests × ${item.photo_limit} photos)` : ''} — ₱{item.price_php.toLocaleString('en-PH')} {item.event_id ? '(event created)' : '(available)'}</li>)}</ul>
        </div>
        {actionError && <p role="alert">{actionError}</p>}
        <div className="admin-order-modal-actions"><button type="button" className="admin-save-event" disabled={Boolean(busy)} onClick={() => void update(selected, { payment_status: selected.payment_status === 'paid' ? 'unpaid' : 'paid' })}>Mark {selected.payment_status === 'paid' ? 'unpaid' : 'paid'}</button>{selected.status !== 'approved' && <button type="button" className="admin-primary-action" disabled={Boolean(busy)} onClick={() => setConfirmApproval(true)}>Approve order</button>}</div>
      </>)}
    </Modal>
  </section>;
}
