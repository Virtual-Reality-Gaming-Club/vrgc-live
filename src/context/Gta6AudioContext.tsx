import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useRouter } from 'next/router';
import { GTA6_CAMPAIGN_CONFIG } from '@/config/gta6Campaign';

interface YTPlayer {
  playVideo: () => void;
  pauseVideo: () => void;
  mute: () => void;
  unMute: () => void;
  setVolume: (vol: number) => void;
  setLoop: (loopPlaylists: boolean) => void;
  setShuffle: (shufflePlaylist: boolean) => void;
  getPlayerState?: () => number;
}

interface Gta6AudioContextValue {
  isMusicPlaying: boolean;
  toggleMusic: () => void;
}

const Gta6AudioContext = createContext<Gta6AudioContextValue>({
  isMusicPlaying: true,
  toggleMusic: () => {},
});

export function useGta6Audio() {
  return useContext(Gta6AudioContext);
}

const GTA6_ROUTES = new Set(['/events/gta6', '/events/gta6/ticket']);
const YT_IFRAME_ID = 'gta6-yt-playlist-player';

function detectMobileDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const narrowOrCoarse =
    window.matchMedia?.('(max-width: 768px), (pointer: coarse)').matches ?? false;
  const mobileUa = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
    navigator.userAgent || ''
  );
  return narrowOrCoarse || mobileUa;
}

export function Gta6AudioProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const isGta6Route = GTA6_ROUTES.has(router.pathname);

  // Desktop starts unmuted; mobile keeps music muted by default until toggled
  const [isMusicPlaying, setIsMusicPlaying] = useState(true);
  const [isMobileDefault, setIsMobileDefault] = useState(false);
  const [hasActivated, setHasActivated] = useState(isGta6Route);
  const [origin, setOrigin] = useState('');

  const playerRef = useRef<YTPlayer | null>(null);
  const readyRef = useRef(false);
  const userMutedRef = useRef(false);
  const userToggledRef = useRef(false);
  const isGta6RouteRef = useRef(isGta6Route);
  isGta6RouteRef.current = isGta6Route;

  // Fresh random track index once per page load/reload
  const startIndexRef = useRef<number | null>(null);
  if (startIndexRef.current === null) {
    startIndexRef.current = Math.floor(
      Math.random() * GTA6_CAMPAIGN_CONFIG.audioPlaylistTrackCount
    );
  }

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const mobile = detectMobileDevice();
      setIsMobileDefault(mobile);
      if (mobile && !userToggledRef.current) {
        userMutedRef.current = true;
        setIsMusicPlaying(false);
      }
      setOrigin(window.location.origin);
    }
  }, []);

  useEffect(() => {
    if (isGta6Route && !hasActivated) {
      setHasActivated(true);
    }
  }, [isGta6Route, hasActivated]);

  const embedSrc = useMemo(() => {
    if (!hasActivated || !origin) return '';
    const idx = startIndexRef.current ?? 0;
    const params = new URLSearchParams({
      enablejsapi: '1',
      autoplay: isMobileDefault ? '0' : '1',
      mute: isMobileDefault ? '1' : '0',
      controls: '0',
      disablekb: '1',
      fs: '0',
      iv_load_policy: '3',
      list: GTA6_CAMPAIGN_CONFIG.audioPlaylistId,
      listType: 'playlist',
      index: String(idx),
      loop: '1',
      modestbranding: '1',
      playsinline: '1',
      rel: '0',
      origin,
    });
    return `https://www.youtube.com/embed/?${params.toString()}`;
  }, [hasActivated, origin, isMobileDefault]);

  const ensurePlayback = useCallback(() => {
    const player = playerRef.current;
    if (!player || !readyRef.current || userMutedRef.current || !isGta6RouteRef.current) {
      return;
    }
    try {
      player.unMute();
      player.setVolume(65);
      player.playVideo();
    } catch {
      // Autoplay waiting for gesture
    }
  }, []);

  // Attach YT.Player controller to the pre-rendered iframe as soon as iframe_api loads
  useEffect(() => {
    if (!embedSrc || typeof window === 'undefined') return;
    if (playerRef.current) return;

    let cancelled = false;

    const attachPlayer = () => {
      if (cancelled || playerRef.current || !window.YT?.Player) return;
      const el = document.getElementById(YT_IFRAME_ID);
      if (!el) return;

      playerRef.current = new window.YT.Player(YT_IFRAME_ID, {
        events: {
          onReady: (event: { target: YTPlayer }) => {
            if (cancelled) return;
            readyRef.current = true;
            const p = event.target;
            try {
              p.setLoop(true);
              p.setShuffle(true);
              if (!userMutedRef.current && isGta6RouteRef.current) {
                p.unMute();
                p.setVolume(65);
                p.playVideo();
              } else {
                p.pauseVideo();
              }
            } catch {
              // Ignore transient player setup errors
            }
          },
          onStateChange: (event: { data: number; target: YTPlayer }) => {
            if (cancelled) return;
            const playingState = window.YT?.PlayerState?.PLAYING ?? 1;
            const endedState = window.YT?.PlayerState?.ENDED ?? 0;

            if (event.data === playingState && !userMutedRef.current) {
              setIsMusicPlaying(true);
            } else if (event.data === endedState && !userMutedRef.current) {
              try {
                event.target.playVideo();
              } catch {
                // Ignore
              }
            }
          },
        },
      });
    };

    if (window.YT?.Player) {
      attachPlayer();
    } else {
      const prevReady = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        if (typeof prevReady === 'function') prevReady();
        attachPlayer();
      };

      if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
        const script = document.createElement('script');
        script.src = 'https://www.youtube.com/iframe_api';
        script.async = true;
        document.head.appendChild(script);
      }
    }

    return () => {
      cancelled = true;
    };
  }, [embedSrc]);

  // If browser autoplay policy blocked unmuted sound on load, unlock immediately on first gesture
  useEffect(() => {
    if (!isGta6Route || typeof window === 'undefined') return;

    const unlockOnGesture = () => {
      const player = playerRef.current;
      if (!player || !readyRef.current || userMutedRef.current) return;
      const playingState = window.YT?.PlayerState?.PLAYING ?? 1;
      if (player.getPlayerState?.() === playingState) {
        cleanup();
        return;
      }
      ensurePlayback();
    };

    const cleanup = () => {
      window.removeEventListener('pointerdown', unlockOnGesture);
      window.removeEventListener('keydown', unlockOnGesture);
      window.removeEventListener('click', unlockOnGesture);
      window.removeEventListener('touchstart', unlockOnGesture);
      window.removeEventListener('touchend', unlockOnGesture);
    };

    window.addEventListener('pointerdown', unlockOnGesture, { passive: true });
    window.addEventListener('keydown', unlockOnGesture, { passive: true });
    window.addEventListener('click', unlockOnGesture, { passive: true });
    window.addEventListener('touchstart', unlockOnGesture, { passive: true });
    window.addEventListener('touchend', unlockOnGesture, { passive: true });

    return cleanup;
  }, [isGta6Route, ensurePlayback]);

  // Pause when leaving GTA6 routes; resume seamlessly without restarting when returning
  useEffect(() => {
    const player = playerRef.current;
    if (!player || !readyRef.current) return;
    try {
      if (!isGta6Route) {
        player.pauseVideo();
      } else if (!userMutedRef.current) {
        player.unMute();
        player.setVolume(65);
        player.playVideo();
        setIsMusicPlaying(true);
      }
    } catch {
      // Ignore
    }
  }, [isGta6Route]);

  const toggleMusic = useCallback(() => {
    const player = playerRef.current;
    userToggledRef.current = true;
    const nextMuted = !userMutedRef.current;
    userMutedRef.current = nextMuted;
    setIsMusicPlaying(!nextMuted);

    if (!player || !readyRef.current) return;

    try {
      if (nextMuted) {
        player.mute();
        player.pauseVideo();
      } else {
        player.unMute();
        player.setVolume(65);
        player.playVideo();
      }
    } catch {
      // Ignore
    }
  }, []);

  return (
    <Gta6AudioContext.Provider value={{ isMusicPlaying, toggleMusic }}>
      {children}
      {embedSrc && (
        <div
          style={{
            position: 'fixed',
            width: 1,
            height: 1,
            bottom: 0,
            left: 0,
            opacity: 0,
            pointerEvents: 'none',
            overflow: 'hidden',
            zIndex: -1,
          }}
          aria-hidden="true"
        >
          <iframe
            id={YT_IFRAME_ID}
            src={embedSrc}
            width={1}
            height={1}
            allow="autoplay; encrypted-media"
            title="SamVITya GTA VI Soundtrack"
            style={{ border: 0 }}
          />
        </div>
      )}
    </Gta6AudioContext.Provider>
  );
}
