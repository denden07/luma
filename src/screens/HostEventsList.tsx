import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { LayoutTemplate } from 'lucide-react';
import { getEventsByHostCode } from '../services/dataService';
import { getHostCode, clearHostCode } from '../utils/hostAuth';
import { copyTextToClipboard } from '../utils/clipboard';
import type { Event } from '../services/dataService';
import { showErrorPopup } from '../components/ErrorPopup';
import { showCopySuccessPopup } from '../components/CopySuccessPopup';
import { getEntitlements, type Entitlements } from '../services/orderService';
import './HostEventsList.css';

const HostEventsList: React.FC = () => {
  const [events, setEvents] = useState<Event[]>([]);
  const [access, setAccess] = useState<Entitlements | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    loadEvents();
  }, []);

  const loadEvents = async () => {
    setIsLoading(true);

    try {
      const hostCode = getHostCode();
      if (!hostCode) {
        navigate('/host/login');
        return;
      }

      const [allEvents, entitlements] = await Promise.all([getEventsByHostCode(hostCode), getEntitlements(hostCode)]);
      setAccess(entitlements);
      // Sort by date, newest first
      const sortedEvents = allEvents.sort((a, b) => 
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
      setEvents(sortedEvents);
      console.log('[HostEventsList] Loaded', sortedEvents.length, 'events');
    } catch (err) {
      console.error('[HostEventsList] Failed to load events:', err);
      showErrorPopup('We could not load your events. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  };

  const handleLogout = () => {
    const hostCode = getHostCode();
    if (confirm(`Logout from host code ${hostCode}? Make sure you have saved your code!`)) {
      clearHostCode();
      navigate('/host/login');
    }
  };

  const copyHostCode = async () => {
    const hostCode = getHostCode();
    if (!hostCode) return;
    try {
      await copyTextToClipboard(hostCode);
      showCopySuccessPopup('Your host code is ready to paste.');
    } catch (copyError) {
      console.error('[HostEventsList] Could not copy host code:', copyError);
      showErrorPopup('Could not copy host code. Please try again.');
    }
  };

  const hasReachedEventLimit = !access || (access.order_managed ? !access.items.some(item => !item.event_id) : events.length >= 2);

  return (
    <div className="host-events-list">
      <div className="events-header">
        <div className="header-left">
          <h1 className="handwritten">My Events</h1>
          <button className="host-code-badge" type="button" onClick={copyHostCode} title="Copy host code">
            Code: {getHostCode()}
          </button>
        </div>
        <div className="header-right">
          <button 
            className="create-new-button"
            onClick={() => navigate('/host/create')}
            disabled={hasReachedEventLimit || isLoading}
            title={hasReachedEventLimit ? 'No event slots available' : 'Create a new event'}
          >
            {hasReachedEventLimit ? 'Event limit reached' : '+ Create New Event'}
          </button>
          <button 
            className="logout-button"
            onClick={handleLogout}
            title="Logout"
          >
            Logout
          </button>
        </div>
      </div>

      <div className="events-content">
        {isLoading ? (
          <div className="loading-state">
            <div className="spinner"></div>
            <p>Loading events...</p>
          </div>
        ) : events.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">📅</div>
            <h2 className="handwritten">No events yet</h2>
            <p>Create your first event to get started!</p>
            <button 
              className="primary-button"
              onClick={() => navigate('/host/create')}
              disabled={hasReachedEventLimit}
            >
              {hasReachedEventLimit ? 'Event limit reached' : 'Create Event'}
            </button>
          </div>
        ) : (
          <div className="events-grid">
            {events.map((event) => (
              <div 
                key={event.id} 
                className="event-card"
                onClick={() => navigate(event.package_type === 'website' ? `/host/events/${event.id}/website` : `/host/dashboard/${event.id}`)}
              >
                <div className="event-card-header">
                  <h3 className="event-card-name">{event.name}</h3>
                  <span className="event-date">{formatDate(event.date)}</span>
                </div>
                <div className="event-card-footer">
                  <div className="event-limits-preview">
                    {event.package_type !== 'website' && <><span>Guests: {event.guest_limit}</span><span>Photos: {event.photo_limit} / guest</span></>}
                  </div>
                  <div className="event-card-actions">
                    {event.package_type !== 'website' && <button
                      className="view-dashboard-button"
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate(`/host/dashboard/${event.id}`);
                      }}
                    >
                      View Dashboard →
                    </button>}
                    {event.package_type !== 'camera' && <button
                      className="manage-invitation-button"
                      type="button"
                      aria-label={`Manage invitation for ${event.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate(`/host/events/${event.id}/website`);
                      }}
                    >
                      <LayoutTemplate size={17} aria-hidden="true" /> Manage invitation
                    </button>}
                    {event.package_type === 'website' && <button className="view-dashboard-button" type="button" onClick={e => { e.stopPropagation(); navigate(`/host/dashboard/${event.id}/games`); }}>Games &amp; name picker</button>}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default HostEventsList;
