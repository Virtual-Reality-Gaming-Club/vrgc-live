import React, { useCallback, useEffect, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { onAuthStateChanged, User } from 'firebase/auth';
import { BlurText, Gta6SmartTicket } from '@/components';
import { useGta6Audio } from '@/context/Gta6AudioContext';
import { formAuth } from '@/utils/firebase/client';
import {
  checkUserPassStatus,
  fetchGta6EventMeta,
  signInWithOfficialGoogleEmail,
  signOutSamvityaSession,
} from '@/services/samvityaService';
import { Gta6EventMeta, PassStatusResult, TicketCharacterEdition } from '@/types/samvitya';
import { deriveDisplayTicket, MOCK_TEST_TICKETS } from '@/utils/gta6Ticket';
import styles from '@/styles/Gta6TicketRelease.module.css';

const ALLOW_LOCAL_TEST_PREVIEW = process.env.NODE_ENV === 'development';

export default function Gta6TicketReleasePage() {
  const { isMusicPlaying, toggleMusic } = useGta6Audio();
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  // Dev-only testing state so mock tickets render immediately without altering production Firebase flows
  const [isTestPreview, setIsTestPreview] = useState(ALLOW_LOCAL_TEST_PREVIEW);
  const [testVariant, setTestVariant] = useState<TicketCharacterEdition>('jason');

  const [eventMeta, setEventMeta] = useState<Gta6EventMeta | null>(null);
  const [passChecking, setPassChecking] = useState(false);
  const [passStatus, setPassStatus] = useState<PassStatusResult | null>(null);

  const refreshPass = useCallback(async (email: string) => {
    setPassChecking(true);
    try {
      const res = await checkUserPassStatus(email);
      setPassStatus(res);
    } finally {
      setPassChecking(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchGta6EventMeta().then((meta) => {
      if (active) setEventMeta(meta);
    });

    const unsub = onAuthStateChanged(formAuth, async (currentUser) => {
      if (!active) return;
      setUser(currentUser);
      setAuthReady(true);
      if (currentUser?.email) {
        await refreshPass(currentUser.email);
      } else {
        setPassStatus(null);
      }
    });

    return () => {
      active = false;
      unsub();
    };
  }, [refreshPass]);

  const handleSignIn = async () => {
    setAuthError('');
    setAuthLoading(true);
    try {
      const { userEmail } = await signInWithOfficialGoogleEmail();
      await refreshPass(userEmail);
    } catch (err: unknown) {
      const firebaseErr = err as { code?: string; message?: string };
      if (firebaseErr?.code === 'auth/popup-closed-by-user') {
        setAuthError('Google sign-in popup was closed before finishing.');
      } else {
        setAuthError(firebaseErr?.message || 'Sign-in failed. Please try again.');
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    setAuthError('');
    await signOutSamvityaSession();
    setPassStatus(null);
  };

  const displayTicket =
    ALLOW_LOCAL_TEST_PREVIEW && isTestPreview
      ? MOCK_TEST_TICKETS[testVariant]
      : deriveDisplayTicket(passStatus, eventMeta);

  return (
    <>
      <Head>
        <title>Smart Ticket Release — GTA VI | SamVITya 2026 | VRGC VIT Bhopal</title>
        <meta
          name="description"
          content="Access your interactive 3D GTA VI playing session pass for SamVITya 2026 at Gaming Lab LC-005, VIT Bhopal. Supports 2-page Front & Back print with oversized verification QR."
        />
      </Head>

      <main className={styles.releasePage}>
        <div className={`${styles.backdropWrap} ${styles.noPrint}`} aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/gta6/jasonlucia.webp" alt="" className={styles.backdropArt} />
        </div>

        <div className={styles.container}>
          <div className={`${styles.topNavRow} ${styles.noPrint}`}>
            <Link href="/events/gta6" className={styles.backLink}>
              &larr; Back to GTA VI Event
            </Link>

            <div className={styles.topNavRight}>
              <button
                type="button"
                onClick={toggleMusic}
                className={`${styles.audioToggleBtn} ${
                  isMusicPlaying ? styles.audioToggleBtnActive : ''
                }`}
                aria-label={isMusicPlaying ? 'Turn off music' : 'Turn on music'}
                title={isMusicPlaying ? 'Turn off music' : 'Turn on music'}
                aria-pressed={isMusicPlaying}
              >
                {isMusicPlaying ? (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                    <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                    <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                  </svg>
                ) : (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                    <line x1="23" y1="9" x2="17" y2="15" />
                    <line x1="17" y1="9" x2="23" y2="15" />
                  </svg>
                )}
              </button>

              <div className={styles.samvityaBrandPill}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/logos/samvitya-2026.png"
                  alt="SamVITya 2026"
                  className={styles.samvityaLogo}
                />
              </div>
            </div>
          </div>

          <header className={`${styles.heroHeader} ${styles.noPrint}`}>
            <span className={styles.eyebrow}>
              SamVITya 2026 &bull; Gaming Lab LC-005
            </span>
            <h1 className={styles.pageTitle}>
              <BlurText
                as="span"
                text="grand theft auto"
                animateBy="letters"
                delay={14}
                direction="bottom"
                stepDuration={0.16}
                threshold={0}
                animationFrom={{ opacity: 0, y: 14 }}
              />
              <span className={styles.titleRoman}>VI</span>
            </h1>
            <p className={styles.leadCopy}>
              Session Pass &bull; 4th &ndash; 6th December
            </p>
          </header>

          <section className={styles.windowSurface} aria-label="Smart Pass Release Window">
            {ALLOW_LOCAL_TEST_PREVIEW && (
              <div className={`${styles.testToolbar} ${styles.noPrint}`}>
                <div className={styles.testVariantRow}>
                  {isTestPreview ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setTestVariant('jason')}
                        className={`${styles.testTabBtn} ${
                          testVariant === 'jason' ? styles.testTabActive : ''
                        }`}
                      >
                        Male Solo
                      </button>
                      <button
                        type="button"
                        onClick={() => setTestVariant('lucia')}
                        className={`${styles.testTabBtn} ${
                          testVariant === 'lucia' ? styles.testTabActive : ''
                        }`}
                      >
                        Female Solo
                      </button>
                      <button
                        type="button"
                        onClick={() => setTestVariant('duo')}
                        className={`${styles.testTabBtn} ${
                          testVariant === 'duo' ? styles.testTabActive : ''
                        }`}
                      >
                        Duo / Double Run
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsTestPreview(false)}
                        className={styles.testTabBtn}
                      >
                        Google Auth
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setIsTestPreview(true)}
                      className={`${styles.testTabBtn} ${styles.testTabActive}`}
                    >
                      Preview Mock Pass
                    </button>
                  )}
                </div>
              </div>
            )}

            {ALLOW_LOCAL_TEST_PREVIEW && isTestPreview && displayTicket && (
              <Gta6SmartTicket ticket={displayTicket} />
            )}

            {!(ALLOW_LOCAL_TEST_PREVIEW && isTestPreview) && (!authReady || passChecking) && (
              <div className={styles.authBox}>
                <h2 className={styles.authTitle}>Checking Pass</h2>
                <p className={styles.authCopy}>
                  Verifying your registration with VRGC SamVITya.
                </p>
              </div>
            )}

            {!(ALLOW_LOCAL_TEST_PREVIEW && isTestPreview) && authReady && !passChecking && !user && (
              <div className={styles.authBox}>
                <h2 className={styles.authTitle}>Sign In For Your Pass</h2>
                <p className={styles.authCopy}>
                  Sign in with your registered Google account to view your PS5 station, slot time,
                  and entry QR.
                </p>
                <button
                  type="button"
                  onClick={handleSignIn}
                  disabled={authLoading}
                  className={styles.ctaBtn}
                >
                  {authLoading ? 'Signing In...' : 'Sign in with Google'}
                </button>
                {authError && (
                  <div className={styles.alertError} role="alert">
                    {authError}
                  </div>
                )}
              </div>
            )}

            {!(ALLOW_LOCAL_TEST_PREVIEW && isTestPreview) && authReady && !passChecking && user && (
              <div>
                <div className={`${styles.accountRow} ${styles.noPrint}`}>
                  <div>
                    <div className={styles.surfaceLabel}>Signed In As</div>
                    <div className={styles.accountEmail}>{user.email}</div>
                  </div>
                  <button type="button" onClick={handleSignOut} className={styles.ctaGhost}>
                    Sign Out
                  </button>
                </div>

                {displayTicket && <Gta6SmartTicket ticket={displayTicket} />}

                {!displayTicket && passStatus?.status === 'not_found' && (
                  <div className={styles.authBox}>
                    <h2 className={styles.authTitle}>No Pass Issued For This Email</h2>
                    <p className={styles.authCopy}>
                      No verified SamVITya GTA VI ticket was found for{' '}
                      <strong>{user.email}</strong>. Sign in with the email used on VTOP or contact
                      VRGC coordinators at Gaming Lab LC-005.
                    </p>
                    <button
                      type="button"
                      onClick={() => user.email && refreshPass(user.email)}
                      className={styles.ctaGhost}
                    >
                      Refresh Pass Check
                    </button>
                  </div>
                )}

                {passStatus?.status === 'unavailable' && (
                  <div className={styles.authBox}>
                    <h2 className={styles.authTitle}>Pass Verification Offline</h2>
                    <p className={styles.authCopy}>
                      Unable to connect to the ticket verification service right now.
                    </p>
                    <div className={styles.alertError} role="alert">
                      {passStatus.error}
                    </div>
                    <button
                      type="button"
                      onClick={() => user.email && refreshPass(user.email)}
                      className={styles.ctaGhost}
                    >
                      Retry Verification
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </main>
    </>
  );
}
