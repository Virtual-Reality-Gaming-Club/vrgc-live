import { useEffect, useRef, useState } from 'react';
import { GTA6_CAMPAIGN_CONFIG } from '@/config/gta6Campaign';
import styles from '@/styles/Gta6Event.module.css';

const tracks = GTA6_CAMPAIGN_CONFIG.eventTracks.map(
  (fileName) => `/gta6/audio/${encodeURIComponent(fileName)}`
);

function playAudio(audio: HTMLAudioElement) {
  // A blocked or interrupted play request leaves the Play control available.
  void audio.play().catch(() => {});
}

function playNextTrack(audio: HTMLAudioElement, queue: string[]) {
  const nextTrack = queue.shift();
  if (!nextTrack) return;

  queue.push(nextTrack);
  audio.src = nextTrack;
  playAudio(audio);
}

export function Gta6EventMusic() {
  const audioRef = useRef<HTMLAudioElement>(null);
  const queueRef = useRef<string[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const queue = [...tracks];
    for (let index = queue.length - 1; index > 0; index -= 1) {
      const other = Math.floor(Math.random() * (index + 1));
      [queue[index], queue[other]] = [queue[other], queue[index]];
    }

    queueRef.current = queue;
    playNextTrack(audio, queue);
    return () => audio.pause();
  }, []);

  const togglePlayback = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      if (audio.error) audio.load();
      playAudio(audio);
    } else {
      audio.pause();
    }
  };

  const buttonLabel = isPlaying ? 'Pause music' : 'Play music';

  return (
    <>
      <button
        type="button"
        className={styles.floatingIconBtn}
        aria-label={buttonLabel}
        title={buttonLabel}
        onClick={togglePlayback}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9 18V5l12-2v13" />
          <ellipse cx="6" cy="18" rx="3" ry="2" />
          <ellipse cx="18" cy="16" rx="3" ry="2" />
        </svg>
      </button>

      <audio
        ref={audioRef}
        preload="metadata"
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={(event) => playNextTrack(event.currentTarget, queueRef.current)}
        onError={() => setIsPlaying(false)}
      />
    </>
  );
}
