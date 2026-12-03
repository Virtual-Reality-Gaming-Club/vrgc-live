import React, { useCallback, useEffect, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/router';
import { onAuthStateChanged, User } from 'firebase/auth';
import { BlurText } from '@/components/BlurText';

const Gta6MemberTicket = dynamic(
  () => import('@/components/Gta6MemberTicket').then((m) => m.Gta6MemberTicket),
  { ssr: false }
);
import { useGta6Audio } from '@/context/Gta6AudioContext';
import { useMemberPassReveal } from '@/hooks/useMemberPassReveal';
import { formAuth } from '@/utils/firebase/client';
import {
  checkMemberPassStatus,
  signInWithOfficialGoogleEmail,
  signOutSamvityaSession,
} from '@/services/samvityaService';
import { MemberPassResult } from '@/types/samvitya';
import styles from '@/styles/Gta6TicketRelease.module.css';

export default function Gta6TicketReleasePage() {
  const router = useRouter();
  const { isMusicPlaying, toggleMusic } = useGta6Audio();
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  const [memberChecking, setMemberChecking] = useState(false);
  const [memberStatus, setMemberStatus] = useState<MemberPassResult | null>(null);

  const refreshMemberPass = useCallback(async (email: string) => {
    setMemberChecking(true);
    try {
      const res = await checkMemberPassStatus(email);
      setMemberStatus(res);
    } finally {
      setMemberChecking(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    const unsub = onAuthStateChanged(formAuth, async (currentUser) => {
      if (!active) return;
      setUser(currentUser);
      setAuthReady(true);
      if (currentUser?.email) {
        await refreshMemberPass(currentUser.email);
      } else {
        setMemberStatus(null);
      }
    });

    return () => {
      active = false;
      unsub();
    };
  }, [refreshMemberPass]);

  const handleSignIn = async () => {
    setAuthError('');
    setAuthLoading(true);
    try {
      const { userEmail } = await signInWithOfficialGoogleEmail();
      await refreshMemberPass(userEmail);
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
    setMemberStatus(null);
  };

  const displayMember = memberStatus?.status === 'found' ? memberStatus.member : null;
  const { bakedAssets, awaitingReveal, ticketVisible, showTicket } =
    useMemberPassReveal(displayMember);

  // If navigated from /events/gta6 "Show Ticket" button, trigger the ticket reveal directly
  useEffect(() => {
    if (router.isReady && router.query.show === '1' && displayMember && !ticketVisible) {
      showTicket();
    }
  }, [router.isReady, router.query.show, displayMember, ticketVisible, showTicket]);

  return (
    <>
      <Head>
        <title>VRGC Member Pass — GTA VI | SamVITya 2026 | VRGC VIT Bhopal</title>
        <meta
          name="description"
          content="Sign in with your Google account to verify your VRGC membership and load your SamVITya 2026 GTA VI Member Pass with portrait photo and verification QR."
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
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                    <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                    <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                  </svg>
                ) : (
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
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
              VRGC Members Pass &bull; SamVITya 2026 &bull; Gaming Lab LC-005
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
              VRGC Members Only Access &bull; 4th &ndash; 6th December
            </p>
          </header>

          <section className={styles.windowSurface} aria-label="Smart Pass Release Window">
            {(!authReady || memberChecking) && (
              <div className={styles.authBox}>
                <h2 className={styles.authTitle}>Checking VRGC Member Registry</h2>
                <p className={styles.authCopy}>
                  Verifying your Google account against the official VRGC members table.
                </p>
              </div>
            )}

            {authReady && !memberChecking && !user && (
              <div className={styles.authBox}>
                <h2 className={styles.authTitle}>VRGC Member Sign-In</h2>
                <p className={styles.authCopy}>
                  Sign in with your VRGC Google email to verify membership and unlock your
                  SamVITya GTA VI Member Pass.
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

            {authReady && !memberChecking && user && (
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

                {displayMember && !ticketVisible && (
                  <div className={styles.authBox}>
                    <h2 className={styles.authTitle}>VRGC Membership Verified</h2>
                    <p className={styles.authCopy}>
                      <strong>{displayMember.name}</strong> ({displayMember.registrationNumber}) &bull;{' '}
                      {displayMember.team} &ndash; {displayMember.position}
                    </p>
                    <button
                      type="button"
                      onClick={showTicket}
                      disabled={awaitingReveal}
                      className={styles.ctaBtn}
                    >
                      {awaitingReveal ? 'Preparing Pass...' : 'Show Ticket'}
                    </button>
                  </div>
                )}

                {displayMember && ticketVisible && (
                  <Gta6MemberTicket
                    member={displayMember}
                    prebakedAssets={bakedAssets}
                  />
                )}

                {!displayMember && memberStatus?.status === 'not_found' && (
                  <div className={styles.authBox}>
                    <h2 className={styles.authTitle}>Not Found in VRGC Members</h2>
                    <p className={styles.authCopy}>
                      No active member entry was found for <strong>{user.email}</strong> in the VRGC
                      members database. Member pass loading is currently open to club members only
                      &mdash; please sign in with your registered club Google email.
                    </p>
                    <button
                      type="button"
                      onClick={() => user.email && refreshMemberPass(user.email)}
                      className={styles.ctaGhost}
                    >
                      Refresh Member Check
                    </button>
                  </div>
                )}

                {memberStatus?.status === 'blocked' && (
                  <div className={styles.authBox}>
                    <h2 className={styles.authTitle}>Member Pass Unavailable</h2>
                    <p className={styles.authCopy}>
                      The member record for <strong>{memberStatus.email}</strong> is currently
                      marked inactive
                      {memberStatus.reason ? ` (${memberStatus.reason})` : ''}. Contact VRGC leads
                      for assistance.
                    </p>
                  </div>
                )}

                {memberStatus?.status === 'unavailable' && (
                  <div className={styles.authBox}>
                    <h2 className={styles.authTitle}>Members Registry Offline</h2>
                    <p className={styles.authCopy}>
                      Unable to connect to the VRGC Firestore members service right now.
                    </p>
                    <div className={styles.alertError} role="alert">
                      {memberStatus.error}
                    </div>
                    <button
                      type="button"
                      onClick={() => user.email && refreshMemberPass(user.email)}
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
