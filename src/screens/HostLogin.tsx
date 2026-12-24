import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { loginHost } from '../services/dataService';
import { saveHostCode } from '../utils/hostAuth';
import { showErrorPopup } from '../components/ErrorPopup';
import logo from '../assets/madetogetherlogo-transparent.png';
import './HostLogin.css';

const HostLogin: React.FC = () => {
  const [code, setCode] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const navigate = useNavigate();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      const cleanCode = code.trim().toUpperCase();
      
      if (!cleanCode) {
        throw new Error('Please enter a host code');
      }

      if (cleanCode.length !== 6) {
        throw new Error('Host code must be exactly 6 characters');
      }

      // Verify the code exists in the backend
      await loginHost(cleanCode);
      
      // Save to localStorage for session persistence
      saveHostCode(cleanCode);
      
      // Success - redirect to events list
      navigate('/host');
    } catch (err) {
      console.error('[HostLogin] Login failed:', err);
      showErrorPopup(err instanceof Error ? err.message : 'Unable to sign in. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="host-login">
      <div className="login-layout">
        <section className="login-intro" aria-label="Made Together">
          <img className="login-logo" src={logo} alt="made together - Our moments. Our story." />
          <h1>Invitations, guests, games &amp; photos, all together.</h1>
          <p>Create digital invitations, manage guest lists and seating, play games and raffles, and capture memories with a digital disposable camera.</p>
        </section>
        <div className="login-container">
          <p className="login-card-eyebrow">WELCOME BACK</p>
          <h2>Host login</h2>
          <p className="login-subtitle">
            Enter your host code to manage your events.
          </p>

          <form onSubmit={handleLogin} className="login-form">
            <div className="form-group">
              <label htmlFor="hostCode">Host code</label>
              <input
                type="text"
                id="hostCode"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="Enter 6-character code"
                maxLength={6}
                required
                disabled={isLoading}
                autoComplete="off"
                className="code-input"
              />
              <small>Enter the six-character code provided by your administrator.</small>
            </div>

            <div className="form-actions">
              <button
                type="submit"
                className="primary-button"
                disabled={isLoading || code.length !== 6}
              >
                {isLoading ? 'Logging in...' : 'Continue to my events'}
              </button>
            </div>
          </form>

          <div className="login-packages">
            <p>Planning something special?</p>
            <Link to="/host/packages">Explore packages</Link>
          </div>

          <div className="help-section">
            <h3>What's a host code?</h3>
            <p>
              Your host code gives you access to your events. Keep it somewhere safe
              so you can return to your dashboard whenever you need it.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default HostLogin;
