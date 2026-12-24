import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { createPurchasedEvent, packageLabel, type Entitlement } from '../services/orderService';
import { getHostCode } from '../utils/hostAuth';
import './EventCreation.css';

export default function PurchasedEventCreation({ items }: { items: Entitlement[] }) {
  const [selected, setSelected] = useState('');
  const [name, setName] = useState('');
  const [date, setDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const available = items.filter(item => !item.event_id);
  const selectedItem = available.find(item => item.id === selected);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const code = getHostCode();
    if (!code) { setError('Your host session has expired. Please log in again.'); return; }
    if (!selected || !Number.isFinite(Date.parse(date))) { setError('Select a package and valid event date.'); return; }
    setBusy(true);
    setError('');
    try {
      const created = await createPurchasedEvent(code, selected, name, new Date(date).toISOString());
      navigate(created.package_type === 'website' ? `/host/events/${created.id}/website` : `/host/dashboard/${created.id}`);
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : 'Could not create event'); }
    finally { setBusy(false); }
  };
  return <div className="event-creation"><div className="creation-container">
    <h1 className="handwritten">Create New Event</h1>
    <p className="subtitle">{available.length} {available.length === 1 ? 'package' : 'packages'} available. Each package creates one event and determines its features.</p>
    {available.length ? <form className="event-form" onSubmit={submit}>
      <div className="form-group"><label htmlFor="purchased-package">Package</label>
        <select id="purchased-package" value={selected} required onChange={event => setSelected(event.target.value)} disabled={busy}>
          <option value="">Select a package</option>
          {available.map(item => {
            const matching = available.filter(other => other.package_type === item.package_type && other.guest_limit === item.guest_limit && other.photo_limit === item.photo_limit);
            return <option key={item.id} value={item.id}>{packageLabel(item.package_type)}{item.package_type !== 'website' ? ` · ${item.guest_limit} guests × ${item.photo_limit} photos` : ''}{matching.length > 1 ? ` · ${matching.findIndex(other => other.id === item.id) + 1} of ${matching.length}` : ''}</option>;
          })}
        </select>
        {selectedItem && <small>{selectedItem.package_type === 'website'
          ? 'Includes website, guest management, seating and games. Camera is not included.'
          : selectedItem.package_type === 'camera'
            ? 'Includes the disposable camera and gallery. Website, guest management and games are not included.'
            : 'Includes website, guest management, seating, games and the disposable camera.'} Camera settings, if included, are configured after event creation.</small>}
      </div>
      <div className="form-group"><label htmlFor="purchased-name">Event name</label><input id="purchased-name" required maxLength={255} value={name} onChange={event => setName(event.target.value)} disabled={busy} /></div>
      <div className="form-group"><label htmlFor="purchased-date">Event date and time</label><input id="purchased-date" type="datetime-local" required value={date} onChange={event => setDate(event.target.value)} disabled={busy} /></div>
      {error && <p role="alert">{error}</p>}
      <div className="form-actions"><button type="button" className="secondary-button" disabled={busy} onClick={() => navigate('/host')}>Cancel</button><button type="submit" className="primary-button" disabled={busy}>{busy ? 'Creating...' : 'Create event'}</button></div>
    </form> : <><p>No unused packages are available for this host code.</p><button className="secondary-button" type="button" onClick={() => navigate('/host')}>Back to events</button></>}
  </div></div>;
}
