import { useEffect, useState } from 'react';
import { changePaymentQr, getPaymentSettings, savePaymentSettings, type PaymentSettings } from '../services/adminService';
import './AdminPaymentSettings.css';

const apiBase = import.meta.env.VITE_API_BASE_URL ?? '';

export default function AdminPaymentSettings({ onError }: { onError: (error: unknown) => void }) {
  const [settings, setSettings] = useState<PaymentSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    getPaymentSettings().then(setSettings).catch(onError);
  }, [onError]);

  const updateText = (key: 'proof_email' | 'proof_facebook' | 'gcash_details' | 'maya_details' | 'bank_details', value: string) => {
    setSettings(current => current ? { ...current, [key]: value } : current);
  };
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!settings) return;
    setBusy(true);
    setMessage('');
    try {
      setSettings(await savePaymentSettings(settings));
      setMessage('Payment details saved.');
    } catch (error) { onError(error); }
    finally { setBusy(false); }
  };
  const updateQr = async (type: 'gcash' | 'maya', file?: File) => {
    setBusy(true);
    setMessage('');
    try {
      const updated = await changePaymentQr(type, file);
      setSettings(current => current ? { ...current, has_gcash_qr: updated.has_gcash_qr, has_maya_qr: updated.has_maya_qr, updated_at: updated.updated_at } : updated);
      setMessage(file ? 'QR image saved.' : 'QR image removed.');
    } catch (error) { onError(error); }
    finally { setBusy(false); }
  };

  if (!settings) return <p>Loading payment settings...</p>;
  return <section className="admin-payment-settings">
    <p className="admin-eyebrow">Manual payments</p>
    <h2>Payment settings</h2>
    <p>These details and QR images are public. Customers can use the contact details to send payment proof.</p>
    <form onSubmit={save}>
      <fieldset disabled={busy}>
      <label>Proof-of-payment email<input type="email" maxLength={255} value={settings.proof_email} onChange={event => updateText('proof_email', event.target.value)} /></label>
      <label>Facebook page URL<input type="url" maxLength={2048} placeholder="https://..." value={settings.proof_facebook} onChange={event => updateText('proof_facebook', event.target.value)} /></label>
      <label>GCash account details<textarea maxLength={2000} value={settings.gcash_details} onChange={event => updateText('gcash_details', event.target.value)} /></label>
      <label>Maya account details<textarea maxLength={2000} value={settings.maya_details} onChange={event => updateText('maya_details', event.target.value)} /></label>
      <label>Bank transfer details<textarea maxLength={2000} value={settings.bank_details} onChange={event => updateText('bank_details', event.target.value)} /></label>
      <button className="admin-primary-action" type="submit" disabled={busy}>Save payment details</button>
      </fieldset>
    </form>
    <div className="admin-payment-qrs">
      {(['gcash', 'maya'] as const).map(type => <div key={type}>
        <h3>{type === 'gcash' ? 'GCash' : 'Maya'} QR</h3>
        {settings[type === 'gcash' ? 'has_gcash_qr' : 'has_maya_qr'] && <>
          <img src={`${apiBase}/api/payment-settings/qr/${type}?v=${encodeURIComponent(settings.updated_at)}`} alt={`${type} payment QR`} />
          <button type="button" disabled={busy} onClick={() => void updateQr(type)}>Remove QR</button>
        </>}
        <label>Upload QR image<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void updateQr(type, file);
        }} /></label>
        <small>PNG, JPEG or WebP, up to 2 MB. QR changes save immediately.</small>
      </div>)}
    </div>
    {message && <p role="status">{message}</p>}
  </section>;
}
