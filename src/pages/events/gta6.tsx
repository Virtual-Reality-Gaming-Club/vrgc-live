import React, { useCallback, useEffect, useRef, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/dist/ScrollTrigger';
import { motion } from 'motion/react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { BlurText, Gta6SmartTicket, ScrollFloat, ScrollVelocity } from '@/components';
import { formAuth } from '@/utils/firebase/client';
import { GTA6_CAMPAIGN_CONFIG } from '@/config/gta6Campaign';
import { useGta6Audio } from '@/context/Gta6AudioContext';
import {
  checkUserPassStatus,
  fetchGta6EventMeta,
  signInWithOfficialGoogleEmail,
  signOutSamvityaSession,
} from '@/services/samvityaService';
import { Gta6EventMeta, PassStatusResult } from '@/types/samvitya';
import { deriveDisplayTicket } from '@/utils/gta6Ticket';
import styles from '@/styles/Gta6Event.module.css';

if (typeof window !== 'undefined') {
  gsap.registerPlugin(ScrollTrigger);
}

type CountdownPhase = 'unset' | 'counting' | 'live' | 'ended';

interface CountdownSnapshot {
  phase: CountdownPhase;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

const UNSET_COUNTDOWN: CountdownSnapshot = {
  phase: 'unset',
  days: 0,
  hours: 0,
  minutes: 0,
  seconds: 0,
};

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function computeCountdown(startIso: string | null, endIso: string | null): CountdownSnapshot {
  if (!startIso) return UNSET_COUNTDOWN;

  const startMs = Date.parse(startIso);
  if (Number.isNaN(startMs)) return UNSET_COUNTDOWN;

  const nowMs = Date.now();
  const diff = startMs - nowMs;

  if (diff > 0) {
    return {
      phase: 'counting',
      days: Math.floor(diff / (1000 * 60 * 60 * 24)),
      hours: Math.floor((diff / (1000 * 60 * 60)) % 24),
      minutes: Math.floor((diff / (1000 * 60)) % 60),
      seconds: Math.floor((diff / 1000) % 60),
    };
  }

  if (endIso) {
    const endMs = Date.parse(endIso);
    if (!Number.isNaN(endMs) && nowMs >= endMs) {
      return { phase: 'ended', days: 0, hours: 0, minutes: 0, seconds: 0 };
    }
  }

  return { phase: 'live', days: 0, hours: 0, minutes: 0, seconds: 0 };
}

function formatConfirmedDate(dateStr?: string): string {
  if (!dateStr) return '4 Dec 2026';
  const parsed = new Date(dateStr);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }
  return dateStr;
}

/**
 * Dynamic multi-phase camera dolly zoom, pan, and subtle roll across Trailer 1 frames.
 */
function computeCameraRig(
  progress: number
): { zoom: number; panX: number; panY: number; rotate: number } {
  const p = Math.max(0, Math.min(1, progress));

  let zoom = 1.04;
  let panX = 0;
  let panY = 0;
  let rotate = 0;

  if (p < 0.25) {
    const t = p / 0.25;
    zoom = 1.04 + t * 0.13;
    panX = -t * 2.4;
    panY = -t * 1.3;
    rotate = -t * 0.4;
  } else if (p < 0.55) {
    const t = (p - 0.25) / 0.3;
    zoom = 1.17 - Math.sin(t * Math.PI) * 0.08;
    panX = -2.4 + t * 4.8;
    panY = -1.3 + t * 2.6;
    rotate = -0.4 + t * 0.8;
  } else if (p < 0.82) {
    const t = (p - 0.55) / 0.27;
    zoom = 1.17 + t * 0.05;
    panX = 2.4 - t * 3.4;
    panY = 1.3 - t * 2.0;
    rotate = 0.4 - t * 0.6;
  } else {
    const t = (p - 0.82) / 0.18;
    zoom = 1.22 - t * 0.18;
    panX = -1.0 * (1 - t);
    panY = -0.7 * (1 - t);
    rotate = -0.2 * (1 - t);
  }

  return { zoom, panX, panY, rotate };
}

export default function GTA6EventPage() {
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [isLowPowerMode, setIsLowPowerMode] = useState(false);
  const [hasScrolled, setHasScrolled] = useState(false);

  // Opening sequence: Rockstar splash -> hardcut popup 2s Doomsday timer -> swipe down to bar
  const [introPhase, setIntroPhase] = useState<'splash' | 'doomsday' | 'minimizing' | 'done'>(
    'splash'
  );
  const introPhaseRef = useRef<'splash' | 'doomsday' | 'minimizing' | 'done'>('splash');
  introPhaseRef.current = introPhase;

  const cinemaCanvasRef = useRef<HTMLDivElement | null>(null);
  const pinnedStageRef = useRef<HTMLDivElement | null>(null);
  const tvVideoPlaneRef = useRef<HTMLDivElement | null>(null);
  const trailerOneVideoRef = useRef<HTMLVideoElement | null>(null);
  const tvZoomFrameRef = useRef<HTMLDivElement | null>(null);
  const tvHoleRef = useRef<HTMLDivElement | null>(null);
  const tvAmbilightRef = useRef<HTMLDivElement | null>(null);
  const tvStandRef = useRef<HTMLDivElement | null>(null);
  const tvVignetteRef = useRef<HTMLDivElement | null>(null);
  const tvInnerCrestRef = useRef<HTMLDivElement | null>(null);
  const heroFadeRef = useRef<HTMLDivElement | null>(null);
  const heroTopFadeRef = useRef<HTMLDivElement | null>(null);
  const outroFadeRef = useRef<HTMLDivElement | null>(null);
  const heroTitleRef = useRef<HTMLHeadingElement | null>(null);
  const progressFillRef = useRef<HTMLDivElement | null>(null);
  const storyBeatsRef = useRef<HTMLElement | null>(null);
  const beat1Ref = useRef<HTMLDivElement | null>(null);
  const beat2Ref = useRef<HTMLDivElement | null>(null);
  const beat3Ref = useRef<HTMLDivElement | null>(null);
  const beat4Ref = useRef<HTMLDivElement | null>(null);

  // Second half: sticky Trailer 2 background behind brief & ticket portal
  const trailerTwoStageRef = useRef<HTMLDivElement | null>(null);
  const trailerTwoCameraRef = useRef<HTMLDivElement | null>(null);
  const trailerTwoVideoRef = useRef<HTMLVideoElement | null>(null);

  const dockSlotRef = useRef<HTMLDivElement | null>(null);
  const floatingBarWrapRef = useRef<HTMLElement | null>(null);
  const portalSectionRef = useRef<HTMLElement | null>(null);

  // GPU TV-cutout zoom & damped camera motion refs (video plays natively via autoPlay/loop)
  const stageSizeRef = useRef({ vw: 1280, vh: 800, holeW: 528 });
  const targetProgressRef = useRef(0);
  const smoothProgressRef = useRef(0);
  const smoothOpenBlendRef = useRef(0);
  const smoothZoomRef = useRef(1);
  const smoothPanXRef = useRef(0);
  const smoothPanYRef = useRef(0);
  const smoothRotateRef = useRef(0);

  // Persistent YouTube Music playlist audio shared across /events/gta6 and /events/gta6/ticket
  const { isMusicPlaying, toggleMusic: handleToggleMusic } = useGta6Audio();

  // SSR-safe countdown (ticks to Dec 4, 2026 6:00 AM IST on client)
  const [countdown, setCountdown] = useState<CountdownSnapshot>(UNSET_COUNTDOWN);

  // Google Sign-In & ticket viewer state
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authActionLoading, setAuthActionLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  const [eventMeta, setEventMeta] = useState<Gta6EventMeta | null>(null);
  const [passChecking, setPassChecking] = useState(false);
  const [passStatus, setPassStatus] = useState<PassStatusResult | null>(null);

  // Opening sequence: splash -> hardcut popup 2s Doomsday timer -> swipe down into timer block
  const advanceFromSplash = useCallback(() => {
    setIntroPhase((prev) => (prev === 'splash' ? 'doomsday' : prev));
  }, []);

  const minimizeDoomsday = useCallback(() => {
    setIntroPhase((prev) => (prev === 'doomsday' ? 'minimizing' : prev));
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (introPhase === 'splash') {
      const splashTimer = window.setTimeout(() => {
        advanceFromSplash();
      }, 2200);
      return () => window.clearTimeout(splashTimer);
    }

    if (introPhase === 'doomsday') {
      const doomsdayTimer = window.setTimeout(() => {
        minimizeDoomsday();
      }, 2000);
      return () => window.clearTimeout(doomsdayTimer);
    }

    if (introPhase === 'minimizing') {
      const doneTimer = window.setTimeout(() => {
        setIntroPhase('done');
      }, 1150);
      return () => window.clearTimeout(doneTimer);
    }
  }, [introPhase, advanceFromSplash, minimizeDoomsday]);

  useEffect(() => {
    if (typeof window === 'undefined' || introPhase === 'done') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        if (introPhase === 'splash') advanceFromSplash();
        else if (introPhase === 'doomsday') minimizeDoomsday();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [introPhase, advanceFromSplash, minimizeDoomsday]);

  // 1. Respect prefers-reduced-motion & adapt animations for mobile / low-end devices
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const motionMq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncPreferences = () => {
      setPrefersReducedMotion(motionMq.matches);
      const nav = navigator as Navigator & { connection?: { saveData?: boolean }; hardwareConcurrency?: number };
      const lowCores = typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency <= 4;
      const saveData = Boolean(nav.connection?.saveData);
      setIsLowPowerMode(motionMq.matches || window.innerWidth <= 768 || lowCores || saveData);
    };
    syncPreferences();
    motionMq.addEventListener('change', syncPreferences);
    window.addEventListener('resize', syncPreferences);
    return () => {
      motionMq.removeEventListener('change', syncPreferences);
      window.removeEventListener('resize', syncPreferences);
    };
  }, []);

  // 2. Continuous Trailer 3 HD playback + On-Demand Auto-Sleeping TV Cutout Zoom -> Fullscreen -> TV Reappears
  useEffect(() => {
    if (typeof window === 'undefined') return;

    let destroyed = false;
    let rafId = 0;

    const syncStageDimensions = () => {
      const stageEl = pinnedStageRef.current;
      const vw = stageEl?.clientWidth || window.innerWidth || 1280;
      const vh = stageEl?.clientHeight || window.innerHeight || 800;
      const holeW = tvHoleRef.current?.offsetWidth || Math.min(520, vw * 0.82, vh * 0.56);
      stageSizeRef.current = { vw, vh, holeW };

      if (tvVideoPlaneRef.current) {
        const baseW = Math.max(vw, vh * (16 / 9));
        const baseH = baseW * (9 / 16);
        tvVideoPlaneRef.current.style.width = `${Math.ceil(baseW)}px`;
        tvVideoPlaneRef.current.style.height = `${Math.ceil(baseH)}px`;
      }
    };

    const applyStageVisuals = (p: number, openBlend: number) => {
      const { vw, vh, holeW } = stageSizeRef.current;
      const isCompact = vw < 768;

      const baseW = Math.max(vw, vh * (16 / 9));
      const tvOffsetVh = isCompact ? -15.5 : -13.5;
      const currentOffsetVh = (1 - openBlend) * tvOffsetVh;
      const tvScale = 1 + openBlend * 4.6;

      if (tvZoomFrameRef.current) {
        if (tvScale >= 3.6) {
          tvZoomFrameRef.current.style.opacity = '0';
          tvZoomFrameRef.current.style.visibility = 'hidden';
        } else {
          tvZoomFrameRef.current.style.visibility = 'visible';
          tvZoomFrameRef.current.style.opacity = '1';
          tvZoomFrameRef.current.style.transform = `translate3d(0, ${currentOffsetVh.toFixed(
            2
          )}svh, 0) scale(${tvScale.toFixed(4)})`;
        }
      }

      if (tvAmbilightRef.current) {
        tvAmbilightRef.current.style.opacity = Math.max(0, 1 - openBlend * 2.2).toFixed(3);
      }
      if (tvStandRef.current) {
        tvStandRef.current.style.opacity = Math.max(0, 1 - openBlend * 1.5).toFixed(3);
      }

      if (tvInnerCrestRef.current) {
        const logoAlpha = Math.max(0, 1 - smoothstep(0.004, 0.075, p));
        tvInnerCrestRef.current.style.opacity = logoAlpha.toFixed(3);
      }

      if (tvVignetteRef.current) {
        const vigOpacity = 0.2 + openBlend * 0.78;
        tvVignetteRef.current.style.opacity = vigOpacity.toFixed(3);
      }

      if (heroFadeRef.current) {
        const heroAlpha = Math.max(0, 1 - smoothstep(0.008, 0.11, p));
        const heroY = smoothstep(0, 0.12, p) * 36;
        heroFadeRef.current.style.opacity = heroAlpha.toFixed(3);
        heroFadeRef.current.style.transform = `translate3d(0, ${heroY.toFixed(1)}px, 0)`;
      }

      if (heroTopFadeRef.current) {
        const topAlpha = Math.max(0, 1 - smoothstep(0.015, 0.13, p));
        heroTopFadeRef.current.style.opacity = topAlpha.toFixed(3);
      }

      if (outroFadeRef.current) {
        const outroAlpha = smoothstep(0.81, 0.93, p);
        const outroY = (1 - outroAlpha) * 28;
        outroFadeRef.current.style.opacity = outroAlpha.toFixed(3);
        outroFadeRef.current.style.transform = `translate3d(0, ${outroY.toFixed(1)}px, 0)`;
      }

      if (tvVideoPlaneRef.current) {
        const tvBaseScale = Math.max(0.18, holeW / baseW);
        const desiredRig =
          prefersReducedMotion || isLowPowerMode
            ? { zoom: 1, panX: 0, panY: 0, rotate: 0 }
            : computeCameraRig(p);

        const targetZoom = 1 + (desiredRig.zoom - 1) * openBlend;
        const targetPanX = desiredRig.panX * openBlend;
        const targetPanY = desiredRig.panY * openBlend;
        const targetRot = desiredRig.rotate * openBlend;

        smoothZoomRef.current += (targetZoom - smoothZoomRef.current) * 0.085;
        smoothPanXRef.current += (targetPanX - smoothPanXRef.current) * 0.085;
        smoothPanYRef.current += (targetPanY - smoothPanYRef.current) * 0.085;
        smoothRotateRef.current += (targetRot - smoothRotateRef.current) * 0.085;

        const basePlaneScale = tvBaseScale + (1 - tvBaseScale) * openBlend;
        const totalScale = basePlaneScale * smoothZoomRef.current;

        tvVideoPlaneRef.current.style.transform = `translate3d(calc(-50% + ${smoothPanXRef.current.toFixed(
          2
        )}%), calc(-50% + ${currentOffsetVh.toFixed(2)}svh + ${smoothPanYRef.current.toFixed(
          2
        )}%), 0) scale(${totalScale.toFixed(4)}) rotate(${smoothRotateRef.current.toFixed(2)}deg)`;
      }
    };

    const tick = () => {
      rafId = 0;
      if (destroyed) return;
      if (introPhaseRef.current === 'splash' || introPhaseRef.current === 'doomsday') {
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      const targetP = targetProgressRef.current;
      smoothProgressRef.current += (targetP - smoothProgressRef.current) * 0.11;

      const p = Math.max(0, Math.min(1, smoothProgressRef.current));
      const enterT = smoothstep(0.004, 0.14, p);
      const easedEnter = 1 - Math.pow(1 - enterT, 2.2);
      const exitRaw = smoothstep(0.80, 0.94, p);
      const easedExit = 1 - Math.pow(exitRaw, 1.8);
      const desiredOpenBlend = Math.min(easedEnter, easedExit);

      smoothOpenBlendRef.current += (desiredOpenBlend - smoothOpenBlendRef.current) * 0.15;

      applyStageVisuals(p, smoothOpenBlendRef.current);

      const unsettled =
        Math.abs(targetP - smoothProgressRef.current) > 0.00025 ||
        Math.abs(desiredOpenBlend - smoothOpenBlendRef.current) > 0.0004 ||
        (openBlendDiffCheck(p, smoothOpenBlendRef.current) &&
          (Math.abs(smoothPanXRef.current) > 0.015 || Math.abs(smoothPanYRef.current) > 0.015));

      function openBlendDiffCheck(curP: number, blend: number): boolean {
        const rig =
          prefersReducedMotion || isLowPowerMode
            ? { zoom: 1, panX: 0, panY: 0, rotate: 0 }
            : computeCameraRig(curP);
        const tz = 1 + (rig.zoom - 1) * blend;
        return Math.abs(tz - smoothZoomRef.current) > 0.0006;
      }

      if (unsettled) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        smoothProgressRef.current = targetP;
        smoothOpenBlendRef.current = desiredOpenBlend;
        applyStageVisuals(targetP, desiredOpenBlend);
      }
    };

    const scheduleTick = () => {
      if (!destroyed && !rafId) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    syncStageDimensions();
    applyStageVisuals(0, 0);

    // Ensure Trailer 3 autoplays smoothly & pauses cleanly when Part I scrolls offscreen
    const vid = trailerOneVideoRef.current;
    let vidObserver: IntersectionObserver | null = null;
    if (vid) {
      vid.muted = true;
      const tryPlayTrailerOne = () => {
        const pr = vid.play();
        if (pr && typeof pr.catch === 'function') pr.catch(() => {});
      };
      tryPlayTrailerOne();
      vid.addEventListener('loadeddata', tryPlayTrailerOne);

      if (cinemaCanvasRef.current && typeof IntersectionObserver !== 'undefined') {
        vidObserver = new IntersectionObserver(
          (entries) => {
            const entry = entries[0];
            if (!entry) return;
            if (entry.isIntersecting) tryPlayTrailerOne();
            else vid.pause();
          },
          { rootMargin: '250px 0px' }
        );
        vidObserver.observe(cinemaCanvasRef.current);
      }
    }

    const onViewportResize = () => {
      syncStageDimensions();
      applyStageVisuals(smoothProgressRef.current, smoothOpenBlendRef.current);
      ScrollTrigger.refresh();
      scheduleTick();
    };
    window.addEventListener('resize', onViewportResize);

    const resizeObserver =
      typeof ResizeObserver !== 'undefined' && pinnedStageRef.current
        ? new ResizeObserver(onViewportResize)
        : null;
    if (resizeObserver && pinnedStageRef.current) {
      resizeObserver.observe(pinnedStageRef.current);
    }

    const triggerEl = cinemaCanvasRef.current;
    const seqTrigger = triggerEl
      ? ScrollTrigger.create({
          trigger: triggerEl,
          start: 'top top',
          end: 'bottom bottom',
          scrub: true,
          invalidateOnRefresh: true,
          onUpdate: (self) => {
            targetProgressRef.current = self.progress;
            if (progressFillRef.current) {
              progressFillRef.current.style.transform = `scaleX(${self.progress.toFixed(4)})`;
            }
            scheduleTick();
          },
        })
      : null;

    scheduleTick();

    return () => {
      destroyed = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onViewportResize);
      vidObserver?.disconnect();
      resizeObserver?.disconnect();
      seqTrigger?.kill();
    };
  }, [prefersReducedMotion, isLowPowerMode]);

  // 3. Lightweight story beat reveals & lazy second-half Trailer 2 playback
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const vid = trailerTwoVideoRef.current;
    const stageEl = trailerTwoStageRef.current;
    let vidObserver: IntersectionObserver | null = null;

    let vidLoaded = false;
    if (vid) {
      vid.playbackRate = 0.72;
      if (stageEl && typeof IntersectionObserver !== 'undefined') {
        vidObserver = new IntersectionObserver(
          (entries) => {
            const entry = entries[0];
            if (!entry) return;
            if (entry.isIntersecting) {
              if (!vidLoaded) {
                vidLoaded = true;
                vid.load();
              }
              const p = vid.play();
              if (p && typeof p.catch === 'function') p.catch(() => {});
            } else {
              vid.pause();
            }
          },
          { rootMargin: '850px 0px' }
        );
        vidObserver.observe(stageEl);
      }
    }

    const ctx = gsap.context(() => {
      [beat1Ref.current, beat2Ref.current, beat3Ref.current, beat4Ref.current].forEach(
        (beat, index) => {
          if (!beat) return;
          const xStart = isLowPowerMode ? 0 : index % 2 === 0 ? -18 : 18;
          gsap.fromTo(
            beat,
            { x: xStart, y: 14, force3D: true },
            {
              x: 0,
              y: 0,
              force3D: true,
              duration: isLowPowerMode ? 0.45 : 0.65,
              ease: 'power3.out',
              scrollTrigger: {
                trigger: beat,
                start: 'top 88%',
                toggleActions: 'play none none reverse',
              },
            }
          );
        }
      );

      if (!isLowPowerMode && trailerTwoStageRef.current && trailerTwoCameraRef.current) {
        gsap.fromTo(
          trailerTwoCameraRef.current,
          { scale: 1.04, xPercent: -1.5, force3D: true },
          {
            scale: 1.18,
            xPercent: 1.5,
            force3D: true,
            ease: 'none',
            scrollTrigger: {
              trigger: trailerTwoStageRef.current,
              start: 'top bottom',
              end: 'bottom top',
              scrub: 0.45,
            },
          }
        );
      }

      gsap.utils.toArray<HTMLElement>(`.${styles.factRow}`).forEach((row, idx) => {
        gsap.fromTo(
          row,
          { opacity: 0, y: 12, force3D: true },
          {
            opacity: 1,
            y: 0,
            force3D: true,
            duration: 0.45,
            delay: isLowPowerMode ? 0 : idx * 0.04,
            ease: 'power3.out',
            scrollTrigger: {
              trigger: row,
              start: 'top 90%',
              toggleActions: 'play none none reverse',
            },
          }
        );
      });

      gsap.utils
        .toArray<HTMLElement>(`.${styles.sectionEyebrow}, .${styles.heroKicker}`)
        .forEach((el) => {
          gsap.fromTo(
            el,
            { opacity: 0, y: 10, force3D: true },
            {
              opacity: 1,
              y: 0,
              force3D: true,
              duration: 0.45,
              ease: 'power2.out',
              scrollTrigger: {
                trigger: el,
                start: 'top 92%',
                toggleActions: 'play none none reverse',
              },
            }
          );
        });
    });

    let alive = true;
    document.fonts?.ready.then(() => {
      if (alive) ScrollTrigger.refresh();
    });

    return () => {
      alive = false;
      vidObserver?.disconnect();
      ctx.revert();
    };
  }, [isLowPowerMode]);

  useEffect(() => {
    if (introPhase === 'done' && typeof window !== 'undefined') {
      const id = window.setTimeout(() => ScrollTrigger.refresh(), 100);
      return () => window.clearTimeout(id);
    }
  }, [introPhase]);

  // Track scroll threshold AND compositor-locked fixed<->absolute countdown docking (zero heavy-scroll jitter)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    let rafId = 0;
    let isDocked: boolean | null = null;
    let lastDockedTop = -1;

    const syncBarDock = () => {
      rafId = 0;
      const cinemaEl = cinemaCanvasRef.current;
      const pastHeroScroll = cinemaEl
        ? cinemaEl.getBoundingClientRect().bottom <= window.innerHeight + 2
        : false;
      setHasScrolled((prev) => (prev === pastHeroScroll ? prev : pastHeroScroll));

      const bar = floatingBarWrapRef.current;
      const slot = dockSlotRef.current;
      if (!bar || !slot) return;

      const slotRect = slot.getBoundingClientRect();
      const bottomGap = window.innerWidth <= 768 ? 9 : 15;
      const fixedTop = window.innerHeight - bar.offsetHeight - bottomGap;
      const shouldDock = slotRect.top <= fixedTop;

      if (shouldDock) {
        const slotPageTop = Math.round(slotRect.top + window.scrollY);
        if (isDocked !== true || Math.abs(slotPageTop - lastDockedTop) > 1) {
          isDocked = true;
          lastDockedTop = slotPageTop;
          bar.style.position = 'absolute';
          bar.style.bottom = 'auto';
          bar.style.top = `${slotPageTop}px`;
          bar.style.transform = 'translate3d(-50%, 0, 0)';
        }
      } else if (isDocked !== false) {
        isDocked = false;
        bar.style.position = 'fixed';
        bar.style.top = 'auto';
        bar.style.bottom = `${bottomGap}px`;
        bar.style.transform = 'translate3d(-50%, 0, 0)';
      }
    };

    const scheduleDock = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(syncBarDock);
      }
    };

    syncBarDock();
    window.addEventListener('scroll', scheduleSyncWrapper, { passive: true });
    window.addEventListener('resize', scheduleSyncWrapper, { passive: true });

    function scheduleSyncWrapper() {
      scheduleDock();
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', scheduleSyncWrapper);
      window.removeEventListener('resize', scheduleSyncWrapper);
    };
  }, []);

  // 4. Live client-only countdown ticker targeting 4th December 6:00 AM IST
  useEffect(() => {
    const startIso = GTA6_CAMPAIGN_CONFIG.eventStartIso;
    const endIso = GTA6_CAMPAIGN_CONFIG.eventEndIso;
    const tick = () => setCountdown(computeCountdown(startIso, endIso));
    tick();
    if (!startIso || Number.isNaN(Date.parse(startIso))) return;
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);

  // 5. Real Firestore event metadata & Auth listener
  const refreshUserPassState = useCallback(async (email: string) => {
    setPassChecking(true);
    try {
      const status = await checkUserPassStatus(email);
      setPassStatus(status);
    } finally {
      setPassChecking(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchGta6EventMeta().then((meta) => {
      if (active) setEventMeta(meta);
    });

    const unsubscribe = onAuthStateChanged(formAuth, async (currentUser) => {
      if (!active) return;
      setUser(currentUser);
      setAuthReady(true);

      if (currentUser?.email) {
        await refreshUserPassState(currentUser.email);
      } else {
        setPassStatus(null);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [refreshUserPassState]);

  const scrollToTarget = (ref: React.RefObject<HTMLElement | null>) => {
    ref.current?.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
      block: 'start',
    });
  };

  const handleGetPassCta = async () => {
    setAuthError('');
    if (user) {
      scrollToTarget(portalSectionRef);
      return;
    }

    setAuthActionLoading(true);
    try {
      const { userEmail } = await signInWithOfficialGoogleEmail();
      scrollToTarget(portalSectionRef);
      await refreshUserPassState(userEmail);
    } catch (err: unknown) {
      const firebaseErr = err as { code?: string; message?: string };
      if (firebaseErr?.code === 'auth/popup-closed-by-user') {
        setAuthError('Google sign-in popup was cancelled.');
      } else {
        setAuthError(firebaseErr?.message || 'Sign-in failed. Please try again.');
      }
      scrollToTarget(portalSectionRef);
    } finally {
      setAuthActionLoading(false);
    }
  };

  const handleSignOut = async () => {
    setAuthError('');
    await signOutSamvityaSession();
    setPassStatus(null);
  };

  // Persistent soundtrack audio is managed by Gta6AudioProvider in _app.tsx

  // Derive read-only ticket object whenever user is issued or a verified SamVITya passholder
  const displayTicket = deriveDisplayTicket(passStatus, eventMeta);

  const heroRevealed = introPhase === 'minimizing' || introPhase === 'done';

  const heroCtaText = user
    ? displayTicket
      ? 'View your ticket'
      : 'Check ticket status'
    : authActionLoading
    ? 'Signing in...'
    : 'Sign in for ticket';

  return (
    <>
      <Head>
        <title>GTA VI Playing Sessions — SamVITya 2026 | VRGC VIT Bhopal</title>
        <meta
          name="description"
          content="VRGC presents Grand Theft Auto VI playing sessions at VIT Bhopal's first SamVITya starting 4th December 6:00 AM. Sign in with Google to view your official pass."
        />
      </Head>

      {/* ── 1. ORIGINAL BRANCH ROCKSTAR LOGO REVEAL LOADING SPLASH ── */}
      {introPhase === 'splash' && (
        <div
          className="rstar-loading-screen no-print"
          onClick={advanceFromSplash}
          role="button"
          tabIndex={0}
          aria-label="GTA VI SamVITya intro screen, click to enter"
        >
          <div className="rstar-logo-stage">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/gta6/gta6_official_logo.png"
              alt="Grand Theft Auto VI"
              className="rstar-standalone-img"
              loading="eager"
              decoding="sync"
              style={{
                width: 'clamp(280px, 45vw, 560px)',
              }}
            />
          </div>
          <div className="rstar-skip-pill">CLICK TO SKIP &rarr;</div>
        </div>
      )}

      {/* ── 2. HARDCUT POPUP 2S DOOMSDAY TIMER (ONLY TIME, THEN SWIPES DOWN TO BAR) ── */}
      {(introPhase === 'doomsday' || introPhase === 'minimizing') && (
        <div
          className={`${styles.doomsdayOverlay} ${
            introPhase === 'doomsday' ? styles.doomsdayActive : styles.doomsdayMinimizing
          }`}
          onClick={minimizeDoomsday}
        >
          <div className={styles.doomsdayClock}>
            <span>
              {countdown.phase === 'unset' ? '--' : String(countdown.days).padStart(2, '0')}
            </span>
            <span className={styles.doomsdaySep}>:</span>
            <span>
              {countdown.phase === 'unset' ? '--' : String(countdown.hours).padStart(2, '0')}
            </span>
            <span className={styles.doomsdaySep}>:</span>
            <span>
              {countdown.phase === 'unset' ? '--' : String(countdown.minutes).padStart(2, '0')}
            </span>
            <span className={styles.doomsdaySep}>:</span>
            <span>
              {countdown.phase === 'unset' ? '--' : String(countdown.seconds).padStart(2, '0')}
            </span>
          </div>
        </div>
      )}

      <main className={styles.page}>
        {/* ── 1ST HALF: REFERENCE TV CUTOUT ZOOM -> CONTINUOUS TRAILER 3 -> TV REAPPEARS ── */}
        <div ref={cinemaCanvasRef} className={styles.cinemaCanvas}>
          <div ref={pinnedStageRef} className={styles.pinnedMediaStage} aria-hidden="true">
            <div ref={tvVideoPlaneRef} className={styles.tvVideoBackdrop}>
              <video
                ref={trailerOneVideoRef}
                src={GTA6_CAMPAIGN_CONFIG.trailer1VideoUrl}
                className={styles.scrollVideo}
                autoPlay
                loop
                muted
                playsInline
                preload="auto"
              />
            </div>

            <div ref={tvVignetteRef} className={styles.cinemaVignette} />

            <div ref={tvZoomFrameRef} className={styles.tvZoomFrame}>
              <div ref={tvHoleRef} className={styles.tvHole}>
                <div ref={tvAmbilightRef} className={styles.tvAmbilightRing} />
                <div ref={tvInnerCrestRef} className={styles.tvLogoOverlay}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/gta6/gta6_official_logo.png"
                    alt=""
                    className={styles.tvInnerCrest}
                  />
                </div>
              </div>
              <div ref={tvStandRef} className={styles.tvStand} />
            </div>

            <div className={styles.cinemaProgressRail}>
              <div ref={progressFillRef} className={styles.cinemaProgressFill} />
            </div>
          </div>

          <div className={styles.cinemaOverlayFlow}>
            {/* Scene 1: Smart TV Hero Framing + Elements Below TV */}
            <section className={styles.heroScene} aria-labelledby="campaign-hero-title">
              <div ref={heroTopFadeRef} className={styles.container}>
                <div className={styles.heroTopBar}>
                  <span className={styles.heroTagline}>
                    VRGC Campus Showcase &bull; VIT Bhopal
                  </span>

                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/logos/samvitya-2026.png"
                    alt="SamVITya 2026"
                    className={styles.samvityaLogo}
                  />
                </div>
              </div>

              <div ref={heroFadeRef} className={styles.heroBottom}>
                <div className={styles.container}>
                  <div className={styles.heroComposition}>
                    <div>
                      <div className={styles.heroKicker}>
                        SamVITya 2026 &bull; 4th &ndash; 6th December
                      </div>
                      <h1
                        ref={heroTitleRef}
                        id="campaign-hero-title"
                        className={styles.heroTitle}
                      >
                        <BlurText
                          key={heroRevealed ? 'hero-title-go' : 'hero-title-hold'}
                          as="span"
                          text="grand theft auto"
                          delay={14}
                          animateBy="letters"
                          direction="bottom"
                          stepDuration={0.18}
                          threshold={0}
                          animationFrom={{ opacity: 0, y: 16 }}
                          className={styles.heroTitleWords}
                        />
                        <motion.span
                          key={heroRevealed ? 'hero-vi-go' : 'hero-vi-hold'}
                          initial={{ opacity: 0, scale: 0.86, y: 16 }}
                          animate={
                            heroRevealed
                              ? { opacity: 1, scale: 1, y: 0 }
                              : { opacity: 0, scale: 0.86, y: 16 }
                          }
                          transition={{ duration: 0.42, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
                          className={styles.heroTitleRoman}
                        >
                          VI
                        </motion.span>
                      </h1>
                      <BlurText
                        key={heroRevealed ? 'hero-sub-go' : 'hero-sub-hold'}
                        text="PLAYING SESSIONS BY VRGC AT VIT BHOPAL"
                        delay={16}
                        animateBy="words"
                        direction="bottom"
                        stepDuration={0.18}
                        threshold={0}
                        animationFrom={{ opacity: 0.2, y: 10 }}
                        className={styles.heroSubtitle}
                      />
                    </div>

                    <div className={styles.heroActionCol}>
                      <BlurText
                        key={heroRevealed ? 'hero-copy-go' : 'hero-copy-hold'}
                        text="VIT Bhopal hosts SamVITya for the first time. Sign in with Google on VRGC to view your official GTA VI playing session pass."
                        delay={10}
                        animateBy="words"
                        direction="bottom"
                        stepDuration={0.16}
                        threshold={0}
                        animationFrom={{ opacity: 0.25, y: 6 }}
                        className={styles.heroCopy}
                      />

                      <div className={styles.ctaRow}>
                        <button
                          type="button"
                          onClick={handleGetPassCta}
                          disabled={authActionLoading}
                          className={styles.ctaPrimary}
                        >
                          {heroCtaText}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Ambient floating scroll message (disappears once user scrolls) */}
                </div>
              </div>
            </section>

            {/* Scene 2: Four Slow-Motion Story Beats Over Camera-Zoomed Trailer 1 Frames */}
            <section
              ref={storyBeatsRef}
              className={styles.storyBeatsFlow}
              aria-label="Trailer I Scroll Story"
            >
              <div className={styles.storyBeatBand}>
                <div className={`${styles.container} ${styles.storyBeatLayout}`}>
                  <div ref={beat1Ref} className={styles.storyBeatInner}>
                    <div className={styles.beatEyebrow}>01 &bull; SamVITya 2026</div>
                    <ScrollFloat
                      as="h2"
                      containerClassName={styles.beatHeading}
                      scrollStart="top 84%"
                      scrollEnd="bottom 14%"
                      animationDuration={0.35}
                      stagger={0.008}
                    >
                      samvitya arrives at vit bhopal
                    </ScrollFloat>
                    <BlurText
                      text="VRGC brings Grand Theft Auto VI playing sessions to VIT Bhopal."
                      delay={10}
                      animateBy="words"
                      direction="bottom"
                      stepDuration={0.14}
                      threshold={0.1}
                      animationFrom={{ opacity: 0.15, y: 10 }}
                      className={styles.beatBody}
                    />
                  </div>
                  <div className={styles.beatAside}>
                    <p className={styles.beatEyebrow}>Event dates</p>
                    <h3 className={styles.beatAsideHeading}>4–6 December</h3>
                    <p className={styles.beatBody}>
                      Three days of GTA VI sessions at SamVITya 2026, hosted by VRGC.
                    </p>
                  </div>
                </div>
              </div>

              <div className={styles.storyBeatBand}>
                <div className={`${styles.container} ${styles.storyBeatLayout}`}>
                  <div ref={beat2Ref} className={styles.storyBeatInner}>
                    <div className={styles.beatEyebrow}>02 &bull; Leonida</div>
                    <ScrollFloat
                      as="h2"
                      containerClassName={styles.beatHeading}
                      scrollStart="top 84%"
                      scrollEnd="bottom 14%"
                      animationDuration={0.35}
                      stagger={0.008}
                    >
                      vice city &amp; beyond
                    </ScrollFloat>
                    <BlurText
                      text="Explore the open streets of Leonida across timed console sessions at SamVITya."
                      delay={10}
                      animateBy="words"
                      direction="bottom"
                      stepDuration={0.14}
                      threshold={0.1}
                      animationFrom={{ opacity: 0.15, y: 10 }}
                      className={styles.beatBody}
                    />
                  </div>
                  <div className={styles.beatAside}>
                    <p className={styles.beatEyebrow}>Where to play</p>
                    <h3 className={styles.beatAsideHeading}>Gaming Lab LC-005</h3>
                    <p className={styles.beatBody}>
                      Head to the VIT Bhopal gaming lab for your timed console session.
                    </p>
                  </div>
                </div>
              </div>

              <div className={styles.storyBeatBand}>
                <div className={`${styles.container} ${styles.storyBeatLayout}`}>
                  <div ref={beat3Ref} className={styles.storyBeatInner}>
                    <div className={styles.beatEyebrow}>03 &bull; Gaming Lab LC-005</div>
                    <ScrollFloat
                      as="h2"
                      containerClassName={styles.beatHeading}
                      scrollStart="top 84%"
                      scrollEnd="bottom 14%"
                      animationDuration={0.35}
                      stagger={0.008}
                    >
                      dedicated ps5 stations
                    </ScrollFloat>
                    <BlurText
                      text="Solo, Duo, and Double Run slots hosted by VRGC with verified pass check-in."
                      delay={10}
                      animateBy="words"
                      direction="bottom"
                      stepDuration={0.14}
                      threshold={0.1}
                      animationFrom={{ opacity: 0.15, y: 10 }}
                      className={styles.beatBody}
                    />
                  </div>
                  <div className={styles.beatAside}>
                    <p className={styles.beatEyebrow}>Session lengths</p>
                    <h3 className={styles.beatAsideHeading}>Pick your run</h3>
                    <p className={styles.beatBody}>
                      Solo runs for 35 minutes, Duo for 40 minutes, and Double Run for 80 minutes.
                    </p>
                  </div>
                </div>
              </div>

              <div className={styles.storyBeatBand}>
                <div className={`${styles.container} ${styles.storyBeatLayout}`}>
                  <div ref={beat4Ref} className={styles.storyBeatInner}>
                    <div className={styles.beatEyebrow}>04 &bull; Entry Pass</div>
                    <ScrollFloat
                      as="h2"
                      containerClassName={styles.beatHeading}
                      scrollStart="top 84%"
                      scrollEnd="bottom 14%"
                      animationDuration={0.35}
                      stagger={0.008}
                    >
                      your ticket awaits below
                    </ScrollFloat>
                    <BlurText
                      text="Scroll below to check timings and view your official SamVITya pass."
                      delay={10}
                      animateBy="words"
                      direction="bottom"
                      stepDuration={0.14}
                      threshold={0.1}
                      animationFrom={{ opacity: 0.15, y: 10 }}
                      className={styles.beatBody}
                    />
                  </div>
                  <div className={styles.beatAside}>
                    <p className={styles.beatEyebrow}>Before you arrive</p>
                    <h3 className={styles.beatAsideHeading}>Get your pass ready</h3>
                    <p className={styles.beatBody}>
                      Sign in with Google to view, download, or print your official SamVITya session pass.
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {/* Scene 3: End of 1st Half Scrolling — TV Mode Reappears & Closing Panel */}
            <section className={styles.outroScene} aria-label="SamVITya Showcase Outro">
              <div ref={outroFadeRef} className={styles.container}>
                <div className={styles.outroPanel}>
                  <span className={styles.outroEyebrow}>
                    VRGC &times; VIT Bhopal
                  </span>
                  <h2 className={styles.outroTitle}>
                    welcome to <span className={styles.outroAccent}>leonida</span>
                  </h2>
                  <p className={styles.outroSubtitle}>
                    Review event details below and sign in to access your Gaming Lab LC-005 pass.
                  </p>
                  <div className={styles.ctaRow}>
                    <button
                      type="button"
                      onClick={() => scrollToTarget(portalSectionRef)}
                      className={styles.ctaPrimary}
                    >
                      Go to Session Pass &darr;
                    </button>
                  </div>
                </div>
              </div>
            </section>
          </div>
        </div>

        {/* ── REACTBITS SCROLL VELOCITY TICKER ── */}
        <div className={styles.marqueeBand} aria-hidden="true">
          <ScrollVelocity
            texts={[
              'GRAND THEFT AUTO VI • SAMVITYA 2026 • VIT BHOPAL',
              '4TH – 6TH DECEMBER • GAMING LAB LC-005 • SCROLL FOR PASS ACCESS',
            ]}
            velocity={44}
            numCopies={5}
            className={styles.marqueeText}
          />
        </div>

        {/* ── 2ND HALF: TRAILER 2 PLAYING CONTINUOUSLY IN THE BACKGROUND ── */}
        <div ref={trailerTwoStageRef} className={styles.trailerTwoStage}>
          <div className={styles.trailerTwoStageBg} aria-hidden="true">
            <div ref={trailerTwoCameraRef} className={styles.trailerTwoCamera}>
              <video
                ref={trailerTwoVideoRef}
                src={GTA6_CAMPAIGN_CONFIG.trailer2VideoUrl}
                className={styles.trailerTwoVideo}
                muted
                loop
                playsInline
                preload="none"
              />
            </div>
            <div className={styles.trailerTwoScrim} />
          </div>

          <div className={styles.trailerTwoContent}>
            {/* Event Details Brief Over Trailer 2 Background */}
            <section
              id="event-brief"
              className={styles.briefSection}
              aria-label="SamVITya 2026 VIT Bhopal Event Details"
            >
              <div className={styles.container}>
                <div className={styles.briefGrid}>
                  <div>
                    <div className={styles.briefBrandRow}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src="/logos/samvitya-2026.png"
                        alt="SamVITya 2026"
                        className={styles.briefLogo}
                      />
                    </div>

                    <div className={styles.sectionEyebrow}>Event Details</div>
                    <ScrollFloat
                      as="h2"
                      containerClassName={styles.sectionHeadline}
                      scrollStart="top 86%"
                      scrollEnd="bottom 14%"
                    >
                      SAMVITYA 2026 VIT BHOPAL
                    </ScrollFloat>

                    <BlurText
                      text="Join VRGC at VIT Bhopal's first SamVITya from 4th to 6th December."
                      delay={10}
                      animateBy="words"
                      direction="bottom"
                      stepDuration={0.14}
                      threshold={0}
                      animationFrom={{ opacity: 0.2, y: 8 }}
                      className={styles.sectionLead}
                    />
                  </div>

                  <div className={styles.factsList}>
                    <div className={styles.factRow}>
                      <div className={styles.factLabel}>Event</div>
                      <div className={styles.factValue}>GTA VI Event</div>
                    </div>

                    <div className={styles.factRow}>
                      <div className={styles.factLabel}>Location</div>
                      <div className={styles.factValue}>Gaming Lab LC-005</div>
                    </div>

                    <div className={styles.factRow}>
                      <div className={styles.factLabel}>Hosted By</div>
                      <div className={styles.factValue}>Virtual Reality &amp; Gaming Club (VRGC)</div>
                    </div>

                    <div className={styles.factRow}>
                      <div className={styles.factLabel}>Dates</div>
                      <div className={styles.factValue}>4th December &ndash; 6th December</div>
                    </div>

                    <div className={styles.factRow}>
                      <div className={styles.factLabel}>Slots</div>
                      <div className={styles.slotsGrid}>
                        <div className={styles.slotItem}>
                          <span className={styles.slotTier}>Solo</span>
                          <span className={styles.slotDuration}>35 min</span>
                        </div>
                        <div className={styles.slotItem}>
                          <span className={styles.slotTier}>Duo</span>
                          <span className={styles.slotDuration}>40 min</span>
                        </div>
                        <div className={styles.slotItem}>
                          <span className={styles.slotTier}>Double Run</span>
                          <span className={styles.slotDuration}>80 min</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Reserved space where the floating bottom countdown bar settles upward on scroll */}
                <div ref={dockSlotRef} className={styles.countdownDockSlot} aria-hidden="true" />
              </div>
            </section>

            {/* Official Google Sign-In Ticket Viewer Only Over Trailer 2 Background */}
            <section
              ref={portalSectionRef}
              id="pass-portal"
              className={styles.portalSection}
              aria-label="Official Session Ticket Viewer"
            >
              <div className={styles.container}>
                <div className={styles.portalShell}>
                  <div>
                    <div className={styles.sectionEyebrow}>Session Pass</div>
                    <ScrollFloat
                      as="h2"
                      containerClassName={styles.sectionHeadline}
                      scrollStart="top 86%"
                      scrollEnd="bottom 14%"
                    >
                      YOUR SESSION TICKET
                    </ScrollFloat>
                    <BlurText
                      text="Sign in with your Google account to view, download, or print your official SamVITya GTA VI session pass."
                      delay={10}
                      animateBy="words"
                      direction="bottom"
                      stepDuration={0.14}
                      threshold={0}
                      animationFrom={{ opacity: 0.2, y: 8 }}
                      className={styles.sectionLead}
                    />
                  </div>

                  <div className={styles.portalSurface} aria-live="polite">
                    <div className={styles.portalHeader}>
                      <span className={styles.factLabel}>Pass Verification</span>

                      {!authReady || passChecking ? (
                        <span className={styles.statusText}>Checking</span>
                      ) : !user ? (
                        <span className={styles.statusText}>Signed Out</span>
                      ) : displayTicket ? (
                        <span className={`${styles.statusText} ${styles.statusTextSuccess}`}>
                          Ticket Verified
                        </span>
                      ) : passStatus?.status === 'unavailable' ? (
                        <span className={`${styles.statusText} ${styles.statusTextWarn}`}>
                          Unavailable
                        </span>
                      ) : (
                        <span className={`${styles.statusText} ${styles.statusTextWarm}`}>
                          No Ticket Found
                        </span>
                      )}
                    </div>

                    {(!authReady || passChecking) && (
                      <div>
                        <h3 className={styles.portalTitle}>Checking Ticket Records</h3>
                        <p className={styles.portalCopy}>
                          Verifying your Google account with the VRGC pass registry.
                        </p>
                      </div>
                    )}

                    {authReady && !passChecking && !user && (
                      <div>
                        <h3 className={styles.portalTitle}>Sign In to View Ticket</h3>
                        <p className={styles.portalCopy}>
                          Students must sign in with their Google account to reveal their issued
                          SamVITya GTA VI pass.
                        </p>

                        <div className={styles.ctaRow}>
                          <button
                            type="button"
                            onClick={handleGetPassCta}
                            disabled={authActionLoading}
                            className={styles.ctaPrimary}
                          >
                            {authActionLoading ? 'Signing In...' : 'Sign in with Google'}
                          </button>
                          <Link href="/events/gta6/ticket" className={styles.ctaGhost}>
                            Open Ticket Release Page &rarr;
                          </Link>
                        </div>

                        {authError && (
                          <div className={`${styles.alertNote} ${styles.alertError}`} role="alert">
                            {authError}
                          </div>
                        )}
                      </div>
                    )}

                    {authReady && !passChecking && user && (
                      <div>
                        <div className={styles.accountStrip}>
                          <div>
                            <div className={styles.factLabel}>Signed In As</div>
                            <div className={styles.accountEmail}>{user.email}</div>
                          </div>
                          <button type="button" onClick={handleSignOut} className={styles.subtleBtn}>
                            Sign Out
                          </button>
                        </div>

                        {displayTicket && (
                          <div>
                            <Gta6SmartTicket ticket={displayTicket} />
                            <div style={{ marginTop: '1rem' }} className={styles.noPrint}>
                              <Link href="/events/gta6/ticket" className={styles.ctaGhost}>
                                Open Dedicated Ticket Window &rarr;
                              </Link>
                            </div>
                          </div>
                        )}

                        {!displayTicket && passStatus?.status === 'not_found' && (
                          <div>
                            <h3 className={styles.portalTitle}>No Ticket Issued</h3>
                            <p className={styles.portalCopy}>
                              No issued GTA VI session ticket or SamVITya passholder entry was found
                              for <strong>{user.email}</strong>.
                            </p>
                            <button
                              type="button"
                              onClick={() => user.email && refreshUserPassState(user.email)}
                              className={styles.ctaGhost}
                            >
                              Refresh Status
                            </button>
                          </div>
                        )}

                        {passStatus?.status === 'unavailable' && (
                          <div>
                            <h3 className={styles.portalTitle}>Pass Service Unavailable</h3>
                            <p className={styles.portalCopy}>
                              Could not reach the pass verification service right now.
                            </p>
                            <div
                              className={`${styles.alertNote} ${styles.alertError}`}
                              role="alert"
                            >
                              {passStatus.error}
                            </div>
                            <div style={{ marginTop: '1.35rem' }}>
                              <button
                                type="button"
                                onClick={() => user.email && refreshUserPassState(user.email)}
                                className={styles.ctaGhost}
                              >
                                Retry
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </section>
          </div>
        </div>

        {/* ── FLOATING SCROLL-DOWN MESSAGE (VISIBLE UNTIL END OF HERO SCROLL) ── */}
        {introPhase === 'done' && (
          <div
            className={`${styles.scrollFloatingMsg} ${
              hasScrolled ? styles.scrollFloatingMsgHidden : ''
            }`}
            aria-hidden="true"
          >
            <span>Scroll down for more details</span>
            <span className={styles.scrollFloatingArrow}>&darr;</span>
          </div>
        )}

        {/* ── FLOATING PAGE-WIDE COUNTDOWN BAR (MOVES UP INTO 2ND HALF SLOT ON SCROLL) ── */}
        <aside
          ref={floatingBarWrapRef}
          className={`${styles.floatingBarWrap} ${
            introPhase === 'splash' || introPhase === 'doomsday'
              ? styles.floatingBarHidden
              : styles.floatingBarVisible
          }`}
          aria-label="SamVITya Event Countdown"
        >
          <div className={styles.floatingBar}>
            <div className={styles.floatingBrandGroup}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/logos/samvitya-2026.png"
                alt="SamVITya 2026"
                className={styles.floatingSamvityaLogo}
              />
              <div className={styles.floatingBrandDivider} aria-hidden="true" />
              <div className={styles.floatingBarMeta}>
                <span className={styles.floatingBarTitle}>
                  grand theft auto <span className={styles.floatingBarRoman}>VI</span>
                </span>
                <span className={styles.floatingBarSub}>4th &ndash; 6th December</span>
              </div>
            </div>

            <div className={styles.floatingCountdownGroup}>
              <div className={styles.floatingCountdown} aria-live="polite">
                <div className={styles.floatingUnit}>
                  <span className={styles.floatingNum}>
                    {countdown.phase === 'unset' ? '--' : String(countdown.days).padStart(2, '0')}
                  </span>
                  <span className={styles.floatingUnitLabel}>DAYS</span>
                </div>
                <span className={styles.floatingSep} aria-hidden="true">:</span>
                <div className={styles.floatingUnit}>
                  <span className={styles.floatingNum}>
                    {countdown.phase === 'unset' ? '--' : String(countdown.hours).padStart(2, '0')}
                  </span>
                  <span className={styles.floatingUnitLabel}>HRS</span>
                </div>
                <span className={styles.floatingSep} aria-hidden="true">:</span>
                <div className={styles.floatingUnit}>
                  <span className={styles.floatingNum}>
                    {countdown.phase === 'unset' ? '--' : String(countdown.minutes).padStart(2, '0')}
                  </span>
                  <span className={styles.floatingUnitLabel}>MIN</span>
                </div>
                <span className={styles.floatingSep} aria-hidden="true">:</span>
                <div className={styles.floatingUnit}>
                  <span className={styles.floatingNum}>
                    {countdown.phase === 'unset' ? '--' : String(countdown.seconds).padStart(2, '0')}
                  </span>
                  <span className={styles.floatingUnitLabel}>SEC</span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleToggleMusic}
                className={`${styles.floatingIconBtn} ${
                  isMusicPlaying ? styles.floatingIconBtnActive : ''
                }`}
                aria-label={isMusicPlaying ? 'Turn off music' : 'Turn on music'}
                title={isMusicPlaying ? 'Turn off music' : 'Turn on music'}
                aria-pressed={isMusicPlaying}
              >
                {isMusicPlaying ? (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                    <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                    <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                  </svg>
                ) : (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                    <line x1="23" y1="9" x2="17" y2="15" />
                    <line x1="17" y1="9" x2="23" y2="15" />
                  </svg>
                )}
              </button>
            </div>
          </div>
        </aside>
      </main>
    </>
  );
}
