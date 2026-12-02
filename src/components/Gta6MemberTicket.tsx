import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { VrgcMemberPass } from '@/types/samvitya';
import {
  BakedMemberPassAssets,
  bakeMemberPassAssets,
  exportCombinedBakedPassPng,
  resolveMemberFrontImage,
} from '@/utils/vrgcMemberPass';
import smartStyles from '@/styles/Gta6SmartTicket.module.css';
import memberStyles from '@/styles/Gta6MemberTicket.module.css';

interface Gta6MemberTicketProps {
  member: VrgcMemberPass;
  prebakedAssets?: BakedMemberPassAssets | null;
}

type RevealPhase = 'PREPARING' | 'SHUFFLING' | 'REVEALING' | 'COMPLETE';

const REVEAL_STATUS_LABEL: Record<RevealPhase, string> = {
  PREPARING: 'Preparing your pass',
  SHUFFLING: 'Selecting your pass',
  REVEALING: 'Pass selected',
  COMPLETE: 'Member Pass Ready',
};

function revokeAssetUrls(assets: BakedMemberPassAssets | null) {
  if (!assets) return;
  if (assets.frontUrl.startsWith('blob:')) URL.revokeObjectURL(assets.frontUrl);
  if (assets.backUrl.startsWith('blob:')) URL.revokeObjectURL(assets.backUrl);
}

export const Gta6MemberTicket: React.FC<Gta6MemberTicketProps> = ({
  member,
  prebakedAssets,
}) => {
  const [localAssets, setLocalAssets] = useState<BakedMemberPassAssets | null>(null);
  const [isFlipped, setIsFlipped] = useState(false);
  const [revealKey, setRevealKey] = useState(0);
  const [revealPhase, setRevealPhase] = useState<RevealPhase>('PREPARING');
  const [tiltStyle, setTiltStyle] = useState<React.CSSProperties>({});
  const [downloadingPng, setDownloadingPng] = useState(false);
  const [deckCount, setDeckCount] = useState(7);
  const [mountNode, setMountNode] = useState<HTMLElement | null>(null);

  const revealTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const skipRevealRef = useRef(false);

  const clearRevealTimers = useCallback(() => {
    revealTimersRef.current.forEach(clearTimeout);
    revealTimersRef.current = [];
  }, []);

  const memberKey = `${member.registrationNumber}|${member.gender}|${member.photoUrl || 'avatar'}|${member.qrPayload}`;
  const activeAssets =
    prebakedAssets && prebakedAssets.key === memberKey ? prebakedAssets : localAssets;

  useEffect(() => {
    if (typeof document !== 'undefined') {
      setMountNode(document.body);
    }
    if (typeof window !== 'undefined' && window.innerWidth <= 520) {
      setDeckCount(5);
    }
  }, []);

  // Only bake locally if parent did not already pass matching pre-baked PNGs
  useEffect(() => {
    if (prebakedAssets && prebakedAssets.key === memberKey) {
      setLocalAssets((prev) => {
        revokeAssetUrls(prev);
        return null;
      });
      return;
    }

    let cancelled = false;
    let created: BakedMemberPassAssets | null = null;

    bakeMemberPassAssets(member)
      .then((assets) => {
        if (cancelled) {
          revokeAssetUrls(assets);
          return;
        }
        created = assets;
        setLocalAssets((prev) => {
          revokeAssetUrls(prev);
          return assets;
        });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      if (created) {
        revokeAssetUrls(created);
      }
    };
  }, [member, memberKey, prebakedAssets]);

  // Run the exact multi-card deck shuffle -> selection -> settle reveal sequence once PNGs are baked
  useEffect(() => {
    clearRevealTimers();
    skipRevealRef.current = false;

    if (!activeAssets) {
      setRevealPhase('PREPARING');
      return;
    }

    setRevealPhase('SHUFFLING');
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const shuffleEndsAt = reducedMotion ? 2200 : 4800;
    const selectionHold = reducedMotion ? 1000 : 1250;

    revealTimersRef.current = [
      setTimeout(() => setRevealPhase('REVEALING'), shuffleEndsAt),
      setTimeout(() => setRevealPhase('COMPLETE'), shuffleEndsAt + selectionHold),
    ];

    return () => {
      clearRevealTimers();
    };
  }, [activeAssets, revealKey, clearRevealTimers]);

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    const rotY = nx * 13;
    const rotX = -ny * 11;
    const mx = ((nx + 0.5) * 100).toFixed(1);
    const my = ((ny + 0.5) * 100).toFixed(1);

    setTiltStyle({
      transform: `rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg)`,
      ['--mx' as string]: `${mx}%`,
      ['--my' as string]: `${my}%`,
    });
  }, []);

  const handlePointerLeave = useCallback(() => {
    setTiltStyle({
      transform: 'rotateX(0deg) rotateY(0deg)',
      ['--mx' as string]: '50%',
      ['--my' as string]: '35%',
    });
  }, []);

  const handleFlipToggle = () => {
    clearRevealTimers();
    setRevealPhase('COMPLETE');
    setIsFlipped((prev) => !prev);
  };

  const handleSkipReveal = () => {
    skipRevealRef.current = true;
    clearRevealTimers();
    setRevealPhase('COMPLETE');
  };

  const handleReplayReveal = () => {
    setIsFlipped(false);
    setTiltStyle({
      transform: 'rotateX(0deg) rotateY(0deg)',
      ['--mx' as string]: '50%',
      ['--my' as string]: '35%',
    });
    setRevealKey((k) => k + 1);
  };

  const handleDownloadDualPng = async () => {
    if (!activeAssets || downloadingPng) return;
    setDownloadingPng(true);
    try {
      await exportCombinedBakedPassPng(
        activeAssets.frontUrl,
        activeAssets.backUrl,
        member.registrationNumber
      );
    } finally {
      setDownloadingPng(false);
    }
  };

  const revealVisible = revealPhase !== 'COMPLETE';
  const deckMidIdx = Math.floor(deckCount / 2);
  const templateFallbackImg = resolveMemberFrontImage(member.gender);

  const printDeckMarkup = activeAssets ? (
    <div className={memberStyles.printDeckRoot} aria-hidden="true">
      <div className={memberStyles.printSheetPage}>
        <div className={memberStyles.printCardFrame}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={activeAssets.frontUrl}
            alt={`VRGC ${member.gender} Member Pass Front`}
            className={smartStyles.cardArtImg}
          />
        </div>
        <div className={memberStyles.printPageFooter}>
          Page 1 of 2 &bull; VRGC Member Pass Front ({member.name})
        </div>
      </div>

      <div className={`${memberStyles.printSheetPage} ${memberStyles.printSheetPageLast}`}>
        <div className={memberStyles.printCardFrame}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={activeAssets.backUrl}
            alt={`VRGC Member Pass Back (${member.registrationNumber})`}
            className={smartStyles.cardArtImg}
          />
        </div>
        <div className={memberStyles.printPageFooter}>
          Page 2 of 2 &bull; VRGC Member Pass Back ({member.registrationNumber})
        </div>
      </div>
    </div>
  ) : null;

  return (
    <div className={smartStyles.smartTicketRoot}>
      <div className={`${smartStyles.topBarRow} ${smartStyles.noPrint}`}>
        <div className={smartStyles.editionCluster}>
          <span className={smartStyles.editionPill}>VRGC {member.gender} Member Pass</span>
          <span className={smartStyles.ps5Pill}>{member.team}</span>
        </div>

        <div className={smartStyles.toolbarActions}>
          <button
            type="button"
            onClick={handleFlipToggle}
            disabled={!activeAssets}
            className={`${smartStyles.controlBtn} ${
              isFlipped ? smartStyles.controlBtnActive : ''
            }`}
          >
            {isFlipped ? 'Show Front Pass' : 'Flip for Photo & QR'}
          </button>
          <button
            type="button"
            onClick={handleReplayReveal}
            disabled={!activeAssets}
            className={smartStyles.controlBtn}
          >
            Replay Reveal
          </button>
        </div>
      </div>

      <div className={`${smartStyles.stageWrap} ${smartStyles.noPrint}`}>
        {revealVisible && (
          <div className={smartStyles.revealPanel} aria-live="polite">
            <div className={smartStyles.revealStatus}>
              {REVEAL_STATUS_LABEL[revealPhase]}
            </div>
            {revealPhase === 'PREPARING' ? (
              <div className={smartStyles.prepareCard} aria-hidden="true">
                <span className={smartStyles.prepareSpinner} />
                <span>Preparing pass</span>
              </div>
            ) : (
              <div
                className={`${smartStyles.deckStage} ${
                  revealPhase === 'REVEALING' ? smartStyles.deckSelected : ''
                }`}
                aria-label="Your pass is selected"
              >
                {Array.from({ length: deckCount }, (_, index) => (
                  <div
                    key={`${revealKey}-${index}`}
                    className={`${smartStyles.deckCard} ${
                      index === deckMidIdx ? smartStyles.deckChosen : ''
                    }`}
                    style={
                      {
                        '--card-offset': `${(index - deckMidIdx) * 2}px`,
                        '--card-depth': `${index * -1}px`,
                      } as React.CSSProperties
                    }
                    aria-hidden="true"
                  >
                    {activeAssets ? (
                      <span className={smartStyles.deckPassPair}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={activeAssets.frontUrl} alt="" />
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={activeAssets.backUrl} alt="" />
                      </span>
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={templateFallbackImg} alt="" />
                    )}
                  </div>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={handleSkipReveal}
              className={smartStyles.skipRevealBtn}
            >
              Skip
            </button>
          </div>
        )}

        <div className={smartStyles.stageChamber}>
          <div
            className={`${smartStyles.revealMotionWrap} ${
              revealPhase === 'COMPLETE'
                ? smartStyles.ticketRevealed
                : smartStyles.ticketAwaitingReveal
            }`}
            aria-hidden={revealPhase !== 'COMPLETE'}
          >
            <div
              className={smartStyles.tiltRig}
              style={revealPhase === 'COMPLETE' ? tiltStyle : undefined}
              onPointerMove={revealPhase === 'COMPLETE' ? handlePointerMove : undefined}
              onPointerLeave={revealPhase === 'COMPLETE' ? handlePointerLeave : undefined}
            >
              <div
                className={`${smartStyles.cardFlipper} ${
                  isFlipped ? smartStyles.cardFlipped : ''
                }`}
                onClick={handleFlipToggle}
                role="button"
                tabIndex={revealPhase === 'COMPLETE' ? 0 : -1}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleFlipToggle();
                  }
                }}
                aria-label={
                  isFlipped
                    ? 'Member pass back showing portrait and verification QR. Click to flip to front.'
                    : 'Member pass front showing VRGC details. Click to flip to back for portrait and QR.'
                }
              >
                <div
                  className={`${smartStyles.cardFace} ${smartStyles.cardFrontFace} ${memberStyles.cleanCardFace}`}
                >
                  {activeAssets && (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={activeAssets.frontUrl}
                      alt={`VRGC ${member.gender} Member Pass Front for ${member.name}`}
                      className={smartStyles.cardArtImg}
                      draggable={false}
                    />
                  )}
                  <div className={smartStyles.passLoopShine} aria-hidden="true" />
                  <div className={smartStyles.holoCursorGlare} />
                </div>

                <div
                  className={`${smartStyles.cardFace} ${smartStyles.cardBackFace} ${memberStyles.cleanCardFace}`}
                >
                  {activeAssets && (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={activeAssets.backUrl}
                      alt={`VRGC Member Pass Back for ${member.registrationNumber}`}
                      className={smartStyles.cardArtImg}
                      draggable={false}
                    />
                  )}
                  <div className={smartStyles.passLoopShine} aria-hidden="true" />
                  <div className={smartStyles.holoCursorGlare} />
                </div>
              </div>
            </div>
          </div>
        </div>

        <span className={smartStyles.flipHintCaption}>
          Tap pass to flip between front &amp; member photo + verification QR
        </span>
      </div>

      <div className={`${smartStyles.printActionSection} ${smartStyles.noPrint}`}>
        <div className={smartStyles.actionRow}>
          <button
            type="button"
            onClick={() => window.print()}
            disabled={!activeAssets}
            className={smartStyles.btnPrimary}
          >
            Print 2 Pages (Front &amp; Back)
          </button>
          <button
            type="button"
            onClick={handleDownloadDualPng}
            disabled={!activeAssets || downloadingPng}
            className={smartStyles.btnSecondary}
          >
            {downloadingPng ? 'Preparing PNG...' : 'Download Pass PNG'}
          </button>
        </div>
        <p className={memberStyles.cleanHelperCaption}>
          {activeAssets && !activeAssets.usedFallbackAvatar
            ? 'Portrait synced from VRGCassets • QR links to your VRGC Member Card'
            : 'No member photo found • Showing GTA VI avatar placeholder & QR card link'}
        </p>
      </div>

      {mountNode && printDeckMarkup ? createPortal(printDeckMarkup, mountNode) : null}
    </div>
  );
};
