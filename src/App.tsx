import { useState, useEffect } from 'react';
import { createBrowserRouter, RouterProvider, Routes, Route, Navigate, Outlet, useLocation, useParams } from 'react-router-dom';
import Landing from './screens/Landing';
import NameEntry from './screens/NameEntry';
import Camera from './screens/Camera';
import PhotoGallery from './screens/PhotoGallery';
import Developing from './screens/Developing';
import Uploading from './screens/Uploading';
import Complete from './screens/Complete';
import Message from './screens/Message';
import HostDashboard from './screens/HostDashboard';
import HostGames from './screens/HostGames';
import EventCreation from './screens/EventCreation';
import PurchasedEventCreation from './screens/PurchasedEventCreation';
import HostEventsList from './screens/HostEventsList';
import HostLogin from './screens/HostLogin';
import Packages from './screens/Packages';
import Payment from './screens/Payment';
import AdminLogin from './screens/AdminLogin';
import AdminDashboard from './screens/AdminDashboard';
import WebsiteBuilder from './screens/websiteBuilder/WebsiteBuilder';
import PublicInvitation from './screens/websiteBuilder/PublicInvitation';
import GuestManager from './screens/GuestManager';
import SeatingPlan from './screens/SeatingPlan';
import PrivateRsvp from './screens/PrivateRsvp';
import InvitationWorkspace from './components/InvitationWorkspace';
import ErrorBoundary from './components/ErrorBoundary';
import ErrorPopup from './components/ErrorPopup';
import CopySuccessPopup from './components/CopySuccessPopup';
import CopyrightFooter from './components/CopyrightFooter';
import MessengerBrowserGate from './components/MessengerBrowserGate';
import CameraNotes from './components/CameraNotes';
import logo from './assets/madetogetherlogo-transparent.png';
import { getParticipant, createParticipant, updatePhotosRemaining, saveParticipant } from './utils/participant';
import { createParticipant as createParticipantAPI, getEvent, getPhotoUrl } from './services/dataService';
import type { Event } from './services/dataService';
import { cacheEvent, getCachedEvent, migrateInvalidPhotoUUIDs } from './utils/indexedDBStorage';
import { isHostLoggedIn } from './utils/hostAuth';
import { getAdminSession } from './services/adminService';
import { getEntitlements, type Entitlements } from './services/orderService';
import { getHostCode } from './utils/hostAuth';
import './App.css';

function EventRoute() {
  const { eventToken } = useParams<{ eventToken: string }>();
  const [now, setNow] = useState(() => Date.now());
  const [event, setEvent] = useState<Event | null>(null);
  const [eventError, setEventError] = useState<string | null>(null);
  const [isLoadingEvent, setIsLoadingEvent] = useState(true);
  const [shotsLeft, setShotsLeft] = useState<number>(20);

  useEffect(() => {
    let isCurrent = true;

    const loadEvent = async () => {
      if (!eventToken) {
        setEventError('This event link is incomplete.');
        setIsLoadingEvent(false);
        return;
      }

      setIsLoadingEvent(true);
      setEventError(null);
      try {
        const loadedEvent = await getEvent(eventToken);
        if (!isCurrent) return;
        cacheEvent(loadedEvent).catch(error => {
          console.error('[App] Event cache write failed:', error);
        });
        setEvent(loadedEvent);
        const existingParticipant = getParticipant(eventToken);
        setShotsLeft(existingParticipant?.photosRemaining ?? loadedEvent.photo_limit);
      } catch {
        const cachedEvent = await getCachedEvent(eventToken).catch(() => null);
        if (!isCurrent) return;
        if (cachedEvent) {
          setEvent(cachedEvent);
          const existingParticipant = getParticipant(eventToken);
          setShotsLeft(existingParticipant?.photosRemaining ?? cachedEvent.photo_limit);
        } else {
          setEvent(null);
          setEventError('This event is unavailable. Connect to the internet once, then try again.');
        }
      } finally {
        if (isCurrent) setIsLoadingEvent(false);
      }
    };

    loadEvent();
    return () => { isCurrent = false; };
  }, [eventToken]);

  useEffect(() => {
    if (!eventToken || !event?.start_time || new Date(event.start_time).getTime() <= Date.now()) return;
    let active = true;
    let requestId = 0;
    const refresh = async () => {
      const currentRequest = ++requestId;
      try {
        const latest = await getEvent(eventToken);
        if (!active || currentRequest !== requestId) return;
        setEvent(latest);
        setEventError(null);
        cacheEvent(latest).catch(error => console.error('[App] Event cache write failed:', error));
      } catch (error) {
        console.error('[App] Could not refresh camera schedule:', error);
        if (active && currentRequest === requestId && Date.now() >= new Date(event.start_time!).getTime()) {
          setEventError('Connect to the internet to check when the camera opens.');
        }
      }
    };
    const onVisibilityChange = () => { if (document.visibilityState === 'visible') void refresh(); };
    const openingTime = new Date(event.start_time).getTime();
    let timer: number;
    const scheduleRefresh = () => {
      const delay = Math.max(0, Math.min(openingTime - Date.now() + 100, 2147483647));
      timer = window.setTimeout(() => {
        if (Date.now() < openingTime) scheduleRefresh();
        else void refresh();
      }, delay);
    };
    scheduleRefresh();
    const interval = window.setInterval(() => void refresh(), 30000);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      active = false;
      window.clearTimeout(timer);
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [eventToken, event?.start_time]);

  useEffect(() => {
    const boundaries = [event?.start_time, event?.end_time]
      .filter((value): value is string => Boolean(value))
      .map(value => new Date(value).getTime())
      .filter(value => value >= now)
      .sort((a, b) => a - b);
    if (!boundaries.length) return;
    const delay = Math.max(0, Math.min(boundaries[0] - Date.now() + 1, 2147483647));
    const timer = window.setTimeout(() => setNow(Date.now()), delay);
    return () => window.clearTimeout(timer);
  }, [event?.start_time, event?.end_time, now]);

  const handleNameSubmit = async (name: string) => {
    if (eventToken && event) {
      try {
        // First create participant in backend database to get the ID
        const backendParticipant = await createParticipantAPI(eventToken, name);
        console.log('Participant created in database:', backendParticipant.id);
        
        // Then create participant locally with the same ID from backend
        const participant = createParticipant(eventToken, name, event.photo_limit);
        // Override the participant ID with the one from backend
        participant.participantId = backendParticipant.id;
        saveParticipant(participant);
        
        setShotsLeft(participant.photosRemaining);
      } catch (error) {
        console.error('Failed to create participant in database:', error);
        if (event.package_type) throw error;
        // Fallback: create locally only
        const participant = createParticipant(eventToken, name, event.photo_limit);
        setShotsLeft(participant.photosRemaining);
      }
    }
  };

  const handleCapture = (blob: Blob) => {
    // Photo captured and saved locally - decrement shots
    console.log('Photo captured:', blob.size, 'bytes');
    
    const newShotsLeft = Math.max(0, shotsLeft - 1);
    setShotsLeft(newShotsLeft);
    
    if (eventToken) {
      const participant = getParticipant(eventToken);
      if (participant) {
        updatePhotosRemaining(participant, newShotsLeft);
      }
    }
  };

  const handlePhotoDeleted = (count: number) => {
    // Photo deleted - increment shots back
    console.log('Photo deleted, incrementing shots');
    
    const newShotsLeft = shotsLeft + count;
    setShotsLeft(newShotsLeft);
    
    if (eventToken) {
      const participant = getParticipant(eventToken);
      if (participant) {
        updatePhotosRemaining(participant, newShotsLeft);
      }
    }
  };

  const handleUploadComplete = () => {
    const newShotsLeft = Math.max(0, shotsLeft - 1);
    setShotsLeft(newShotsLeft);
    
    if (eventToken) {
      const participant = getParticipant(eventToken);
      if (participant) {
        updatePhotosRemaining(participant, newShotsLeft);
      }
    }
  };

  // Check if participant exists for this event (bypasses React state timing)
  const checkParticipant = () => {
    return eventToken ? getParticipant(eventToken) !== null : false;
  };

  const isEventOpen = event && ((!event.start_time && !event.package_type) || (
    event.start_time &&
    now >= new Date(event.start_time).getTime() &&
    (!event.end_time || now <= new Date(event.end_time).getTime())
  ));

  if (isLoadingEvent) {
    return <div className="event-state"><p>Loading event...</p></div>;
  }

  if (eventError || !event) {
    return <div className="event-state"><h1 className="handwritten">Event unavailable</h1><p>{eventError}</p></div>;
  }

  if (event.package_type === 'website') {
    return <div className="event-state"><h1>Camera unavailable</h1><p>This event does not include a camera.</p></div>;
  }

  if (!isEventOpen) {
    const schedule = event.start_time && event.end_time
      ? `${new Date(event.start_time).toLocaleString()} - ${new Date(event.end_time).toLocaleString()}`
      : event.start_time
        ? `The camera opens ${new Date(event.start_time).toLocaleString()}.`
        : 'The host has not opened the camera yet.';
    return <main className="event-state camera-closed-state">
      <div className="camera-closed-content">
        <img className="camera-closed-logo" src={logo} alt="Made Together" width="618" height="415" />
        <h1 className="handwritten">Camera is closed</h1>
        <p className="camera-closed-schedule">{schedule}</p>
        <CameraNotes className="camera-closed-notes" />
      </div>
    </main>;
  }

  return (
    <Routes>
      <Route path="/" element={<Landing eventName={event.name} coverPhotoUrl={event.cover_photo_path ? getPhotoUrl(event.cover_photo_path) : undefined} />} />
      <Route 
        path="enter-name" 
        element={
          checkParticipant() ? 
            <Navigate to="../camera" replace /> : 
            <NameEntry onNameSubmit={handleNameSubmit} />
        } 
      />
      <Route 
        path="camera" 
        element={
          checkParticipant() ? 
            <Camera shotsLeft={shotsLeft} onCapture={handleCapture} filterId={event.enabled_filters[0]} /> : 
            <Navigate to="../enter-name" replace />
        } 
      />
      <Route 
        path="gallery" 
        element={
          checkParticipant() && eventToken ? 
            <PhotoGallery eventToken={eventToken} onPhotoDeleted={handlePhotoDeleted} /> : 
            <Navigate to="../enter-name" replace />
        } 
      />
      <Route path="developing" element={<Developing />} />
      <Route 
        path="uploading" 
        element={<Uploading onUploadComplete={handleUploadComplete} />} 
      />
      <Route path="complete" element={<Complete shotsLeft={shotsLeft} />} />
      <Route path="message" element={<Message />} />
    </Routes>
  );
}

// Protected route for host pages
function ProtectedHostRoute({ children }: { children: React.ReactNode }) {
  if (!isHostLoggedIn()) {
    return <Navigate to="/host/login" replace />;
  }
  return <>{children}</>;
}

function ProtectedAdminRoute({ children }: { children: React.ReactNode }) {
  const [isChecking, setIsChecking] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const location = useLocation();

  useEffect(() => {
    getAdminSession().then(() => setIsAuthenticated(true)).catch(() => setIsAuthenticated(false)).finally(() => setIsChecking(false));
  }, []);

  if (isChecking) return <div className="event-state"><p>Checking administrator session...</p></div>;
  return isAuthenticated ? <>{children}</> : <Navigate to="/admin/login" replace state={{ from: location }} />;
}

function EventCreationRoute() {
  const [access, setAccess] = useState<Entitlements | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const code = getHostCode();
    if (!code) return;
    getEntitlements(code).then(setAccess).catch(requestError => setError(requestError instanceof Error ? requestError.message : 'Could not load packages'));
  }, []);
  if (error) return <div className="event-state"><p>{error}</p></div>;
  if (!access) return <div className="event-state"><p>Loading packages...</p></div>;
  return access.order_managed ? <PurchasedEventCreation items={access.items} /> : <EventCreation />;
}

function GamesRoute() {
  const { eventId } = useParams<{ eventId: string }>();
  const [event, setEvent] = useState<Event | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!eventId) return;
    getEvent(eventId).then(setEvent).catch(() => setError('Could not load event.'));
  }, [eventId]);
  if (!eventId || error) return <div className="event-state"><p>{error || 'Event unavailable.'}</p></div>;
  if (!event) return <div className="event-state"><p>Loading event...</p></div>;
  if (event.package_type === 'camera') return <div className="event-state"><p>Games are not included in this package.</p></div>;
  return <HostGames />;
}

function HostPage() {
  return <div className="host-page">
    <div className="host-page-content"><Outlet /></div>
    <CopyrightFooter />
  </div>;
}

function AppContent() {
  const location = useLocation();
  const isAdminRoute = location.pathname.startsWith('/admin');

  return (
    <div
      className={`app ${isAdminRoute ? 'admin-app' : ''}`}
      onContextMenu={isAdminRoute ? undefined : (event) => event.preventDefault()}
      onCopy={isAdminRoute ? undefined : (event) => {
        if (event.isTrusted && !(event.target instanceof HTMLInputElement) && !(event.target instanceof HTMLTextAreaElement)) event.preventDefault();
      }}
    >
      <AppRoutes />
      <ErrorPopup />
      <CopySuccessPopup />
    </div>
  );
}

function AppRoutes() {
  // Run migration on app startup to fix photos with invalid UUIDs
  useEffect(() => {
    migrateInvalidPhotoUUIDs().catch(error => {
      console.error('[App] Photo UUID migration failed:', error);
    });
  }, []);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;

    const handleControllerChange = () => {
      const reloadKey = 'luma-service-worker-reloaded';
      if (!sessionStorage.getItem(reloadKey)) {
        sessionStorage.setItem(reloadKey, 'true');
        window.location.reload();
      }
    };
    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);

    return () => navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
  }, []);

  useEffect(() => {
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
    if (!isIOS) return;

    const preventPageZoom: globalThis.EventListener = (event) => event.preventDefault();
    document.addEventListener('gesturestart', preventPageZoom, { passive: false });

    return () => document.removeEventListener('gesturestart', preventPageZoom);
  }, []);

  return (
    <>
       {/* {isLocalMode() && (
          <div className="local-mode-indicator">LOCAL · CACHE {serviceWorkerStatus.toUpperCase()}</div>
        ) */}
        
        <Routes>
          <Route path="/e/:eventToken/*" element={<MessengerBrowserGate><EventRoute /></MessengerBrowserGate>} />
          <Route path="/admin/login" element={<AdminLogin />} />
          <Route path="/admin" element={<ProtectedAdminRoute><AdminDashboard /></ProtectedAdminRoute>} />
          <Route element={<HostPage />}>
          <Route path="/host/login" element={<HostLogin />} />
          <Route path="/host/packages" element={<Packages />} />
          <Route path="/host/payment" element={<Payment />} />
          <Route path="/host" element={
            <ProtectedHostRoute>
              <HostEventsList />
            </ProtectedHostRoute>
          } />
          <Route path="/host/create" element={
            <ProtectedHostRoute>
              <EventCreationRoute />
            </ProtectedHostRoute>
          } />
          <Route path="/host/dashboard/:eventId" element={
            <ProtectedHostRoute>
              <ErrorBoundary>
                <HostDashboard />
              </ErrorBoundary>
            </ProtectedHostRoute>
          } />
          <Route path="/host/dashboard/:eventId/games" element={
            <ProtectedHostRoute><GamesRoute /></ProtectedHostRoute>
          } />
          <Route path="/host/events/:eventId" element={<ProtectedHostRoute><InvitationWorkspace /></ProtectedHostRoute>}>
            <Route path="website" element={<WebsiteBuilder />} />
            <Route path="guests" element={<GuestManager />} />
            <Route path="seating" element={<SeatingPlan />} />
          </Route>
          </Route>
          <Route path="/rsvp/:token" element={<MessengerBrowserGate><PrivateRsvp /></MessengerBrowserGate>} />
          <Route path="/" element={<Navigate to="/host/login" replace />} />
          <Route path="/:slug" element={<MessengerBrowserGate><PublicInvitation /></MessengerBrowserGate>} />
        </Routes>
    </>
  );
}

const router = createBrowserRouter([{ path: '*', element: <AppContent /> }]);

function App() {
  return <RouterProvider router={router} />;
}

export default App;
