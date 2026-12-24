import { useState } from 'react';
import { Copy, Eye, EyeOff } from 'lucide-react';
import { copyTextToClipboard } from '../utils/clipboard';
import { getHostCode } from '../utils/hostAuth';
import { showCopySuccessPopup } from './CopySuccessPopup';
import { showErrorPopup } from './ErrorPopup';
import './HostCode.css';

export default function HostCode() {
  const [visible, setVisible] = useState(false);
  const code = getHostCode();
  if (!code) return null;

  const copy = async () => {
    try {
      await copyTextToClipboard(code);
      showCopySuccessPopup('Your host code is ready to paste.');
    } catch (error) {
      console.error('Could not copy host code:', error);
      showErrorPopup('Could not copy host code. Please try again.');
    }
  };

  return <div className="host-code-control">
    <span aria-label={visible ? `Host code: ${code}` : 'Host code hidden'}>Code: {visible ? code : '••••••'}</span>
    <button type="button" aria-label={visible ? 'Hide host code' : 'Show host code'} title={visible ? 'Hide host code' : 'Show host code'} aria-pressed={visible} onClick={() => setVisible(current => !current)}>
      {visible ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
    </button>
    <button type="button" aria-label="Copy host code" title="Copy host code" onClick={() => void copy()}><Copy size={17} aria-hidden="true" /></button>
  </div>;
}
