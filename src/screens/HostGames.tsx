import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { getGuestRoster } from '../services/guestService';
import Modal from '../components/Modal';
import { getHostCode } from '../utils/hostAuth';
import { confirmedGuestNames, parseNames, removeNameAt, wheelRotation } from '../utils/namePicker';
import './HostGames.css';

type Game = 'wheel' | 'picker';
type Winner = { index: number; name: string };

const colors = ['#e7b93c', '#d89175', '#a8b7a3', '#d7c2a1', '#ad9bb7', '#e4a95c'];
const spinDuration = 3500;
const pickDuration = 2400;
const shuffleInterval = 150;

function NameWheel({ names, rotation }: { names: string[]; rotation: number }) {
  const count = names.length;
  const slices = names.map((name, index) => {
    const start = index * 2 * Math.PI / count - Math.PI / 2;
    const end = (index + 1) * 2 * Math.PI / count - Math.PI / 2;
    const x1 = 150 + 148 * Math.cos(start);
    const y1 = 150 + 148 * Math.sin(start);
    const x2 = 150 + 148 * Math.cos(end);
    const y2 = 150 + 148 * Math.sin(end);
    const angle = (index + 0.5) * 360 / count - 90;
    return (
      <g key={index}>
        {count === 1
          ? <circle cx="150" cy="150" r="148" fill={colors[0]} />
          : <path d={`M 150 150 L ${x1} ${y1} A 148 148 0 0 1 ${x2} ${y2} Z`} fill={colors[index % colors.length]} stroke="#181817" strokeWidth="1" />}
        <text transform={`rotate(${angle} 150 150)`} x="278" y="154" textAnchor="end">
          {name.length > 16 ? `${name.slice(0, 15)}…` : name}
        </text>
      </g>
    );
  });

  return (
    <div className="name-wheel-wrap" aria-hidden="true">
      <div className="name-wheel-pointer" />
      <svg className="name-wheel" viewBox="0 0 300 300" style={{ transform: `rotate(${rotation}deg)`, transitionDuration: `${spinDuration}ms` }}>
        {count ? slices : <circle cx="150" cy="150" r="148" fill="#393733" />}
        <circle cx="150" cy="150" r="9" fill="#181817" />
      </svg>
    </div>
  );
}

export default function HostGames() {
  const { eventId } = useParams<{ eventId: string }>();
  const navigate = useNavigate();
  const [game, setGame] = useState<Game>('wheel');
  const [input, setInput] = useState('');
  const [winner, setWinner] = useState<Winner | null>(null);
  const [winnerDialogOpen, setWinnerDialogOpen] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [preview, setPreview] = useState<{ name: string; frame: number } | null>(null);
  const [loadingGuests, setLoadingGuests] = useState(false);
  const [guestMessage, setGuestMessage] = useState('');
  const [guestError, setGuestError] = useState('');
  const spinTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shuffleTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const names = parseNames(input);

  useEffect(() => () => {
    if (spinTimer.current !== null) clearTimeout(spinTimer.current);
    if (shuffleTimer.current !== null) clearInterval(shuffleTimer.current);
  }, []);

  const pick = () => {
    if (!names.length || spinning || loadingGuests) return;
    const index = Math.floor(Math.random() * names.length);
    const selected = { index, name: names[index] };
    setWinner(null);
    setSpinning(true);
    if (game === 'picker') {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        setPreview({ name: 'Choosing a name…', frame: 0 });
      } else {
        let previewIndex = Math.floor(Math.random() * names.length);
        let frame = 0;
        setPreview({ name: names[previewIndex], frame });
        shuffleTimer.current = setInterval(() => {
          if (names.length > 1) previewIndex = (previewIndex + 1 + Math.floor(Math.random() * (names.length - 1))) % names.length;
          setPreview({ name: names[previewIndex], frame: ++frame });
        }, shuffleInterval);
      }
    } else {
      setRotation(current => wheelRotation(current, index, names.length));
    }
    spinTimer.current = setTimeout(() => {
      if (shuffleTimer.current !== null) {
        clearInterval(shuffleTimer.current);
        shuffleTimer.current = null;
      }
      setPreview(null);
      setWinner(selected);
      setWinnerDialogOpen(true);
      setSpinning(false);
      spinTimer.current = null;
    }, game === 'wheel' ? spinDuration : pickDuration);
  };

  const removeWinner = () => {
    if (!winner) return;
    setInput(removeNameAt(names, winner.index).join('\n'));
    setWinner(null);
    setWinnerDialogOpen(false);
  };

  const loadConfirmedGuests = async () => {
    if (loadingGuests || spinning) return;
    if (names.length && !window.confirm('Replace the current game list with confirmed guests?')) return;
    const hostCode = getHostCode();
    if (!eventId || !hostCode) {
      setGuestError('Could not load guests: the event or host session is missing.');
      return;
    }

    setGuestMessage('');
    setGuestError('');
    setLoadingGuests(true);
    try {
      const roster = await getGuestRoster(eventId, hostCode);
      const confirmed = confirmedGuestNames(roster.guests);
      if (!confirmed.length) {
        setGuestMessage('No confirmed guests found. Your current list has not changed.');
        return;
      }
      setInput(confirmed.join('\n'));
      setWinner(null);
      setGuestMessage(`Loaded ${confirmed.length} confirmed ${confirmed.length === 1 ? 'guest' : 'guests'}.`);
    } catch (error) {
      console.error('[HostGames] Failed to load confirmed guests:', error);
      setGuestError('Could not load confirmed guests. Please try again.');
    } finally {
      setLoadingGuests(false);
    }
  };

  return (
    <main className="host-games">
      <div className="host-games-inner">
        <button type="button" className="games-back" onClick={() => navigate(`/host/dashboard/${eventId}`)}>← Back to dashboard</button>
        <header className="games-heading">
          <p>LET'S PLAY</p>
          <h1>Games &amp; name picker</h1>
          <span>One list, two ways to choose.</span>
        </header>

        <div className="games-layout">
          <section className="games-play" aria-label="Name picking game">
            <div className="games-switch" aria-label="Choose a game">
              <button type="button" aria-pressed={game === 'wheel'} disabled={spinning} onClick={() => { setGame('wheel'); setWinner(null); }}>Wheel of names</button>
              <button type="button" aria-pressed={game === 'picker'} disabled={spinning} onClick={() => { setGame('picker'); setWinner(null); }}>Random name picker</button>
            </div>
            {game === 'wheel' ? (
              <NameWheel names={names} rotation={rotation} />
            ) : (
              <div className="picker-display" aria-hidden="true">
                <span>✦</span>
                {preview ? <p key={preview.frame} className="picker-shuffling">{preview.name}</p>
                  : winner ? <p>{winner.name}</p> : <p>Ready to pick<br />a name?</p>}
              </div>
            )}
            <button className="games-primary" type="button" onClick={pick} disabled={!names.length || spinning || loadingGuests}>
              {spinning ? game === 'wheel' ? 'Spinning…' : 'Picking…' : game === 'wheel' ? 'Spin the wheel' : 'Pick a name'}
            </button>
            <div className="games-result" aria-live="polite">
              {spinning && game === 'picker' && <span>Picking a name…</span>}
              {winner && <>
                <span>THE PICK IS</span>
                <strong>{winner.name}</strong>
                <button type="button" onClick={removeWinner} disabled={loadingGuests}>Remove from list</button>
              </>}
            </div>
          </section>

          <section className="games-names">
            <div className="games-names-heading">
              <label htmlFor="game-names">The name list</label>
              <span>{names.length} {names.length === 1 ? 'name' : 'names'}</span>
            </div>
            <p>Enter one name per line or load your confirmed guests. Both games use this same list.</p>
            <button className="games-load-guests" type="button" disabled={spinning || loadingGuests} onClick={loadConfirmedGuests}>
              {loadingGuests ? 'Loading guests…' : 'Load confirmed guests'}
            </button>
            {guestMessage && <p className="games-guest-message" role="status">{guestMessage}</p>}
            {guestError && <p className="games-guest-error" role="alert">{guestError}</p>}
            <textarea id="game-names" value={input} disabled={spinning || loadingGuests} onChange={event => { setInput(event.target.value); setWinner(null); }} placeholder={'Alex\nSam\nJordan'} spellCheck={false} />
            <p className="games-note">Your list is temporary and will be cleared when you leave or refresh this page.</p>
          </section>
        </div>
      </div>
      <Modal isOpen={winnerDialogOpen && winner !== null} onClose={() => setWinnerDialogOpen(false)} className="game-winner-modal" ariaLabel={`Winner: ${winner?.name ?? ''}`}>
        <div className="game-winner-content">
          <span aria-hidden="true">✦</span>
          <p>WE HAVE A WINNER</p>
          <h2>{winner?.name}</h2>
          <button type="button" className="games-primary" onClick={() => setWinnerDialogOpen(false)}>Keep name</button>
          <button type="button" className="game-winner-remove" onClick={removeWinner}>Remove from list</button>
        </div>
      </Modal>
    </main>
  );
}
