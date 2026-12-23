import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { Pause, Play, Volume2, VolumeX } from 'lucide-react';

export interface InvitationMusicHandle {
  start: () => void;
}

const InvitationMusic = forwardRef<InvitationMusicHandle, { src: string; visible: boolean; palette: string }>(
  function InvitationMusic({ src, visible, palette }, ref) {
    const audioRef = useRef<HTMLAudioElement>(null);
    const [playing, setPlaying] = useState(false);
    const [muted, setMuted] = useState(false);
    const [error, setError] = useState('');

    const start = () => {
      const audio = audioRef.current;
      if (!audio) return;
      setError('');
      void audio.play().catch(playError => {
        console.error('Could not play invitation music:', playError);
        setError('Music could not play. Tap play to try again.');
      });
    };
    useImperativeHandle(ref, () => ({ start }));

    return <>
      <audio ref={audioRef} src={src} preload="none" loop
        onPlay={() => { setPlaying(true); setError(''); }}
        onPause={() => setPlaying(false)}
        onVolumeChange={event => setMuted(event.currentTarget.muted)}
        onError={() => setError('Music could not be loaded. Tap play to try again.')} />
      {visible && <div className={`invitation-music-controls invitation-ui-${palette}`} role="group" aria-label="Invitation music">
        <button type="button" aria-label={playing ? 'Pause music' : 'Play music'} title={playing ? 'Pause music' : 'Play music'} onClick={() => {
          if (playing) audioRef.current?.pause();
          else start();
        }}>{playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}</button>
        <button type="button" aria-label={muted ? 'Unmute music' : 'Mute music'} title={muted ? 'Unmute music' : 'Mute music'} onClick={() => {
          if (audioRef.current) audioRef.current.muted = !audioRef.current.muted;
        }}>{muted ? <VolumeX size={18} aria-hidden="true" /> : <Volume2 size={18} aria-hidden="true" />}</button>
        {error && <span className="invitation-music-error" role="status">{error}</span>}
      </div>}
    </>;
  },
);

export default InvitationMusic;
