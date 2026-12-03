import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { GeneratedGtaTicket, TicketCharacterEdition } from '@/types/samvitya';
import {
  buildTicketQrPayload,
  formatSlotSchedule,
  normalizePs5Station,
  resolveTicketEdition,
  TICKET_EDITIONS,
} from '@/utils/gta6Ticket';
import styles from '@/styles/Gta6SmartTicket.module.css';

interface Gta6SmartTicketProps {
  ticket: GeneratedGtaTicket;
  allowSoloGenderPreview?: boolean;
}

type RevealPhase = 'PREPARING' | 'SHUFFLING' | 'REVEALING' | 'COMPLETE';

const REVEAL_STATUS_LABEL: Record<RevealPhase, string> = {
  PREPARING: 'Preparing your pass',
  SHUFFLING: 'Selecting your pass',
  REVEALING: 'Pass selected',
  COMPLETE: 'Smart Pass Ready',
};

const TEMPORARY_PASS_IMAGES = new Set<string>();

interface PassPngData {
  imageSrc: string;
  frontQr: string;
  backQr: string;
  name: string;
  regNumber: string;
  email: string;
  ticketId: string;
  slotSchedule: string;
  ps5Station: string;
  checkInDate: string;
  checkInTime: string;
  tierBadge: string;
  verificationCode: string;
  partnerDetails?: string;
}

function loadCanvasImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Could not load pass image: ${src}`));
    image.src = src;
  });
}

function canvasPngUrl(canvas: HTMLCanvasElement): Promise<string> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Could not encode pass PNG'));
        return;
      }
      const url = URL.createObjectURL(blob);
      TEMPORARY_PASS_IMAGES.add(url);
      resolve(url);
    }, 'image/png');
  });
}

async function renderPassPngs(data: PassPngData): Promise<{ front: string; back: string }> {
  const [art, frontQr, backQr] = await Promise.all([
    loadCanvasImage(data.imageSrc),
    loadCanvasImage(data.frontQr),
    loadCanvasImage(data.backQr),
  ]);
  const width = 840;
  const height = 1560;
  const frontCanvas = document.createElement('canvas');
  frontCanvas.width = width;
  frontCanvas.height = height;
  const front = frontCanvas.getContext('2d');
  if (!front) throw new Error('Canvas is unavailable');

  front.drawImage(art, 0, 0, width, height);
  const frontQrSize = 210;
  const frontQrX = 499;
  const frontQrY = 61;
  front.fillStyle = '#faf7ff';
  front.fillRect(frontQrX, frontQrY, frontQrSize, frontQrSize);
  front.drawImage(frontQr, frontQrX + 10, frontQrY + 10, frontQrSize - 20, frontQrSize - 20);

  const checkIn = front.createLinearGradient(520, 0, width, 0);
  checkIn.addColorStop(0, 'rgba(72,194,238,0)');
  checkIn.addColorStop(0.2, 'rgba(78,198,240,.97)');
  checkIn.addColorStop(1, 'rgba(102,216,246,.99)');
  front.fillStyle = checkIn;
  front.fillRect(520, 411, 320, 134);
  front.textAlign = 'right';
  front.fillStyle = '#080912';
  front.font = '700 17px sans-serif';
  front.fillText(`CHECK-IN • ${data.tierBadge}`, 817, 446, 280);
  front.font = '900 31px sans-serif';
  front.fillText(data.checkInDate, 817, 487, 280);
  front.font = '700 20px sans-serif';
  front.fillText(`${data.checkInTime} • ${data.ps5Station}`, 817, 521, 280);

  const footer = front.createLinearGradient(0, 890, 0, height);
  footer.addColorStop(0, 'rgba(235,118,152,0)');
  footer.addColorStop(0.1, '#e9768e');
  footer.addColorStop(0.48, '#f69268');
  footer.addColorStop(1, '#ffb872');
  front.fillStyle = footer;
  front.fillRect(0, 890, width, 670);
  front.textAlign = 'left';
  front.fillStyle = '#130c18';
  const drawFrontField = (label: string, value: string, x: number, y: number, maxWidth: number) => {
    front.font = '700 15px monospace';
    front.fillText(label.toUpperCase(), x, y);
    front.font = '800 25px sans-serif';
    front.fillText(value || '—', x, y + 34, maxWidth);
  };
  drawFrontField('Player Name', data.name, 42, 1000, 340);
  drawFrontField('Reg Number', data.regNumber, 445, 1000, 350);
  drawFrontField('Ticket ID', data.ticketId, 42, 1094, 340);
  drawFrontField('PS5 Allotted', data.ps5Station, 445, 1094, 350);
  drawFrontField('Email ID', data.email, 42, 1188, 750);
  front.fillStyle = '#0b0814';
  front.fillRect(34, 1272, 772, 112);
  front.fillStyle = '#f09572';
  front.font = '700 16px monospace';
  front.fillText('SLOT & TIMING', 54, 1304);
  front.fillStyle = '#ffffff';
  front.font = '700 22px sans-serif';
  front.fillText(data.slotSchedule, 54, 1343, 730);
  if (data.partnerDetails) {
    front.fillStyle = '#130c18';
    front.font = '700 17px sans-serif';
    front.fillText(`PARTNER • ${data.partnerDetails}`, 42, 1424, 750);
  }
  front.fillStyle = '#ffffff';
  front.fillRect(34, 1460, 772, 62);
  front.fillStyle = '#0b0912';
  front.font = '700 18px monospace';
  front.fillText(`LC-005 • ${data.verificationCode}`, 54, 1499, 730);
  const frontUrl = await canvasPngUrl(frontCanvas);

  const backCanvas = document.createElement('canvas');
  backCanvas.width = width;
  backCanvas.height = height;
  const back = backCanvas.getContext('2d');
  if (!back) {
    URL.revokeObjectURL(frontUrl);
    TEMPORARY_PASS_IMAGES.delete(frontUrl);
    throw new Error('Canvas is unavailable');
  }
  const paper = back.createLinearGradient(0, 0, 0, height);
  paper.addColorStop(0, '#fcf4eb');
  paper.addColorStop(0.68, '#fae7d7');
  paper.addColorStop(1, '#f6c9aa');
  back.fillStyle = paper;
  back.fillRect(0, 0, width, height);
  const header = back.createLinearGradient(0, 0, width, 220);
  header.addColorStop(0, '#8b3dff');
  header.addColorStop(0.52, '#dd3c98');
  header.addColorStop(1, '#ff874d');
  back.fillStyle = header;
  back.fillRect(0, 0, width, 220);
  back.fillStyle = '#ffffff';
  back.font = '900 48px sans-serif';
  back.fillText('GRAND THEFT AUTO VI', 42, 88, 750);
  back.font = '700 21px monospace';
  back.fillText(`${data.tierBadge} • ${data.ps5Station}`, 42, 145, 750);

  const qrSize = 425;
  const qrX = (width - qrSize) / 2;
  const qrY = 290;
  back.fillStyle = '#ffffff';
  back.fillRect(qrX - 18, qrY - 18, qrSize + 36, qrSize + 36);
  back.strokeStyle = '#120b1a';
  back.lineWidth = 4;
  back.strokeRect(qrX - 18, qrY - 18, qrSize + 36, qrSize + 36);
  back.drawImage(backQr, qrX, qrY, qrSize, qrSize);
  back.fillStyle = '#120b1a';
  back.textAlign = 'center';
  back.font = '700 18px monospace';
  back.fillText(`SCAN AT GAMING LAB LC-005 • ${data.checkInDate}`, width / 2, 755, 790);

  const fields: Array<[string, string]> = [
    ['Ticket ID', data.ticketId],
    ['Player Name', data.name],
    ['Reg Number', data.regNumber],
    ['Email ID', data.email],
    ['Slot & Timing', data.slotSchedule],
    ['PS5 Allotted', data.ps5Station],
  ];
  if (data.partnerDetails) fields.push(['Partner Details', data.partnerDetails]);
  back.textAlign = 'left';
  fields.forEach(([label, value], index) => {
    const y = 840 + index * 90;
    back.fillStyle = 'rgba(18,11,26,.65)';
    back.font = '700 15px monospace';
    back.fillText(label.toUpperCase(), 52, y);
    back.fillStyle = '#120b1a';
    back.font = '800 24px sans-serif';
    back.fillText(value || '—', 52, y + 34, 730);
    back.strokeStyle = 'rgba(18,11,26,.18)';
    back.lineWidth = 1;
    back.beginPath();
    back.moveTo(52, y + 51);
    back.lineTo(788, y + 51);
    back.stroke();
  });
  const backUrl = await canvasPngUrl(backCanvas);
  return { front: frontUrl, back: backUrl };
}

function extractCheckInTimeOnly(slotTime?: string): string {
  if (!slotTime) return 'Assigned Slot';
  const rangeMatch = slotTime.match(/\d{1,2}:\d{2}\s*(?:AM|PM)\s*[-–]\s*\d{1,2}:\d{2}\s*(?:AM|PM)/i);
  if (rangeMatch) return rangeMatch[0].toUpperCase();
  const match = slotTime.match(/\d{1,2}:\d{2}\s*(?:AM|PM)/i);
  return match ? match[0].toUpperCase() : slotTime;
}

export const Gta6SmartTicket: React.FC<Gta6SmartTicketProps> = ({
  ticket,
  allowSoloGenderPreview = true,
}) => {
  const autoEdition = useMemo(() => resolveTicketEdition(ticket), [ticket]);
  const [selectedEdition, setSelectedEdition] = useState<TicketCharacterEdition>(autoEdition);
  const [isFlipped, setIsFlipped] = useState(false);
  const [revealKey, setRevealKey] = useState(0);
  const [revealPhase, setRevealPhase] = useState<RevealPhase>('PREPARING');
  const [tiltStyle, setTiltStyle] = useState<React.CSSProperties>({});
  const [qrFrontUrl, setQrFrontUrl] = useState('');
  const [qrBackUrl, setQrBackUrl] = useState('');
  const [passPngs, setPassPngs] = useState<{ front: string; back: string } | null>(null);
  const [downloadingPng, setDownloadingPng] = useState(false);
  const [deckCount, setDeckCount] = useState(7);
  const revealTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const skipRevealRef = useRef(false);

  const clearRevealTimers = useCallback(() => {
    revealTimersRef.current.forEach(clearTimeout);
    revealTimersRef.current = [];
  }, []);

  useEffect(() => {
    setSelectedEdition(autoEdition);
  }, [autoEdition]);

  const editionMeta = TICKET_EDITIONS[selectedEdition];
  const ps5Station = normalizePs5Station(ticket.ps5Allotted);
  const slotSchedule = formatSlotSchedule(ticket);
  const checkInDateLabel = (ticket.slotDate || '4 DEC 2026').toUpperCase();
  const checkInTimeLabel = extractCheckInTimeOnly(ticket.slotTime);
  const verificationCode = ticket.verificationCode || ticket.ticketId;
  const qrPayload = useMemo(() => buildTicketQrPayload(ticket), [ticket]);

  const hasExplicitGenderOrDuo =
    autoEdition === 'duo' ||
    Boolean(ticket.gender && ticket.gender.trim()) ||
    Boolean(ticket.characterTheme);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(qrPayload, {
      width: 320,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#090714', light: '#faf7ff' },
    })
      .then((url) => {
        if (active) setQrFrontUrl(url);
      })
      .catch(() => {});

    QRCode.toDataURL(qrPayload, {
      width: 640,
      margin: 2,
      errorCorrectionLevel: 'H',
      color: { dark: '#0c0814', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrBackUrl(url);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [qrPayload]);

  useEffect(() => {
    if (!qrFrontUrl || !qrBackUrl) return;
    let active = true;
    skipRevealRef.current = false;
    setRevealPhase('PREPARING');
    setPassPngs(null);
    clearRevealTimers();
    TEMPORARY_PASS_IMAGES.forEach((url) => URL.revokeObjectURL(url));
    TEMPORARY_PASS_IMAGES.clear();

    renderPassPngs({
      imageSrc: editionMeta.imageSrc,
      frontQr: qrFrontUrl,
      backQr: qrBackUrl,
      name: ticket.userName,
      regNumber: ticket.regNumber || '',
      email: ticket.userEmail,
      ticketId: ticket.ticketId,
      slotSchedule,
      ps5Station,
      checkInDate: checkInDateLabel,
      checkInTime: checkInTimeLabel,
      tierBadge: editionMeta.tierBadge,
      verificationCode,
      partnerDetails: ticket.partnerName
        ? `${ticket.partnerName}${ticket.partnerRegNumber ? ` (${ticket.partnerRegNumber})` : ''}`
        : ticket.partnerRegNumber || undefined,
    }).then(({ front, back }) => {
      if (!active || skipRevealRef.current) {
        URL.revokeObjectURL(front);
        URL.revokeObjectURL(back);
        TEMPORARY_PASS_IMAGES.delete(front);
        TEMPORARY_PASS_IMAGES.delete(back);
        return;
      }
      setPassPngs({ front, back });
      setRevealPhase('SHUFFLING');
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const shuffleEndsAt = reducedMotion ? 2200 : 4800;
      const selectionHold = reducedMotion ? 1000 : 1250;
      revealTimersRef.current = [
        setTimeout(() => setRevealPhase('REVEALING'), shuffleEndsAt),
        setTimeout(() => setRevealPhase('COMPLETE'), shuffleEndsAt + selectionHold),
      ];
    }).catch((error: unknown) => {
      console.error('Ticket reveal PNG generation failed.', error);
      if (active && !skipRevealRef.current) {
        setRevealPhase('SHUFFLING');
        revealTimersRef.current = [setTimeout(() => setRevealPhase('COMPLETE'), 900)];
      }
    });

    return () => {
      active = false;
      clearRevealTimers();
    };
  }, [qrFrontUrl, qrBackUrl, selectedEdition, revealKey, editionMeta.imageSrc, editionMeta.tierBadge,
    ticket.userName, ticket.regNumber, ticket.userEmail, ticket.ticketId, ticket.partnerName,
    ticket.partnerRegNumber, slotSchedule, ps5Station, checkInDateLabel, checkInTimeLabel,
    verificationCode, clearRevealTimers]);

  useEffect(() => () => {
    TEMPORARY_PASS_IMAGES.forEach((url) => URL.revokeObjectURL(url));
    TEMPORARY_PASS_IMAGES.clear();
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth <= 520) {
      setDeckCount(5);
    }
  }, []);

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
    setRevealPhase('PREPARING');
    setRevealKey((k) => k + 1);
  };

  const revealVisible = revealPhase !== 'COMPLETE';

  const handleDownloadDualPng = async () => {
    if (typeof document === 'undefined' || downloadingPng) return;
    setDownloadingPng(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 1640;
      canvas.height = 1480;
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) return;

      const bg = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
      bg.addColorStop(0, '#070a13');
      bg.addColorStop(1, '#140b20');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const loadImage = (src: string) =>
        new Promise<HTMLImageElement | null>((resolve) => {
          const img = new window.Image();
          img.onload = () => resolve(img);
          img.onerror = () => resolve(null);
          img.src = src;
        });

      const [cardArt, frontQrImg, backQrImg] = await Promise.all([
        loadImage(editionMeta.imageSrc),
        qrFrontUrl ? loadImage(qrFrontUrl) : Promise.resolve(null),
        qrBackUrl ? loadImage(qrBackUrl) : Promise.resolve(null),
      ]);

      const fx = 60;
      const fy = 70;
      const fw = 720;
      const fh = 1340;
      if (cardArt) {
        ctx.drawImage(cardArt, fx, fy, fw, fh);
      }

      if (frontQrImg) {
        ctx.fillStyle = '#faf7ff';
        ctx.fillRect(fx + fw * 0.594, fy + fh * 0.039, fw * 0.252, fw * 0.252);
        ctx.drawImage(
          frontQrImg,
          fx + fw * 0.606,
          fy + fh * 0.047,
          fw * 0.228,
          fw * 0.228
        );
      }

      const skyGrad = ctx.createLinearGradient(fx + fw * 0.62, 0, fx + fw * 0.99, 0);
      skyGrad.addColorStop(0, 'rgba(72, 194, 238, 0)');
      skyGrad.addColorStop(0.2, 'rgba(78, 198, 240, 0.97)');
      skyGrad.addColorStop(1, 'rgba(102, 216, 246, 0.99)');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(fx + fw * 0.62, fy + fh * 0.265, fw * 0.365, fh * 0.088);

      ctx.fillStyle = '#080912';
      ctx.textAlign = 'right';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText(
        `CHECK-IN • ${
          ticket.slotNumber
            ? `SLOT #${ticket.slotNumber
                .replace(/block\s*\d+\s*[•\-–|]*\s*/gi, '')
                .replace(/^slot\s*#?/i, '')
                .trim()}`
            : 'SAMVITYA'
        }`,
        fx + fw * 0.96,
        fy + fh * 0.29
      );
      ctx.font = '900 26px sans-serif';
      ctx.fillText(checkInDateLabel, fx + fw * 0.96, fy + fh * 0.316);
      ctx.font = 'bold 17px sans-serif';
      ctx.fillText(`${checkInTimeLabel} • ${ps5Station}`, fx + fw * 0.96, fy + fh * 0.34);

      const sunsetGrad = ctx.createLinearGradient(0, fy + fh * 0.58, 0, fy + fh);
      sunsetGrad.addColorStop(0, 'rgba(235, 118, 152, 0)');
      sunsetGrad.addColorStop(0.08, '#e9768e');
      sunsetGrad.addColorStop(0.42, '#f69268');
      sunsetGrad.addColorStop(1, '#ffb872');
      ctx.fillStyle = sunsetGrad;
      ctx.fillRect(fx, fy + fh * 0.58, fw, fh * 0.42);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#0d0816';
      ctx.font = 'bold 14px monospace';
      ctx.fillText('PLAYER NAME', fx + 34, fy + fh * 0.65);
      ctx.fillText('REG NUMBER', fx + fw * 0.55, fy + fh * 0.65);
      ctx.font = '800 22px sans-serif';
      ctx.fillText(ticket.userName.slice(0, 22), fx + 34, fy + fh * 0.676);
      ctx.fillText((ticket.regNumber || '—').slice(0, 18), fx + fw * 0.55, fy + fh * 0.676);

      ctx.font = 'bold 14px monospace';
      ctx.fillText('TICKET ID', fx + 34, fy + fh * 0.715);
      ctx.fillText('PS5 ALLOTTED', fx + fw * 0.55, fy + fh * 0.715);
      ctx.font = '800 18px sans-serif';
      ctx.fillText(ticket.ticketId.slice(0, 22), fx + 34, fy + fh * 0.74);
      ctx.fillText(ps5Station, fx + fw * 0.55, fy + fh * 0.74);

      ctx.font = 'bold 14px monospace';
      ctx.fillText('EMAIL ID', fx + 34, fy + fh * 0.774);
      ctx.font = '800 18px sans-serif';
      ctx.fillText(ticket.userEmail, fx + 34, fy + fh * 0.798);

      ctx.fillStyle = '#0b0814';
      ctx.fillRect(fx + 30, fy + fh * 0.818, fw - 60, 74);
      ctx.fillStyle = '#f09572';
      ctx.font = 'bold 13px monospace';
      ctx.fillText('SLOT & TIMING', fx + 48, fy + fh * 0.838);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText(slotSchedule, fx + 48, fy + fh * 0.86, fw - 96);

      if (ticket.partnerName || ticket.partnerRegNumber) {
        ctx.fillStyle = '#0d0816';
        ctx.font = 'bold 14px monospace';
        ctx.fillText(
          `PARTNER: ${ticket.partnerName || 'Registered Duo'} (${ticket.partnerRegNumber || 'Duo'})`,
          fx + 34,
          fy + fh * 0.896
        );
      }

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(fx + 30, fy + fh * 0.916, fw - 60, 66);
      ctx.fillStyle = '#0b0912';
      ctx.font = 'bold 18px monospace';
      ctx.fillText(`LAB LC-005 • ${verificationCode}`, fx + 48, fy + fh * 0.946);

      const bx = 860;
      const by = 70;
      const bw = 720;
      const bh = 1340;
      const backPaper = ctx.createLinearGradient(0, by, 0, by + bh);
      backPaper.addColorStop(0, '#fcf4eb');
      backPaper.addColorStop(0.68, '#fae7d7');
      backPaper.addColorStop(1, '#f6c9aa');
      ctx.fillStyle = backPaper;
      ctx.fillRect(bx, by, bw, bh);

      const headerGrad = ctx.createLinearGradient(bx, by, bx + bw, by + 160);
      headerGrad.addColorStop(0, '#8b3dff');
      headerGrad.addColorStop(0.52, '#dd3c98');
      headerGrad.addColorStop(1, '#ff874d');
      ctx.fillStyle = headerGrad;
      ctx.fillRect(bx, by, bw, 165);

      ctx.fillStyle = '#ffffff';
      ctx.font = '900 38px sans-serif';
      ctx.fillText('GRAND THEFT AUTO VI', bx + 42, by + 76);
      ctx.font = 'bold 18px monospace';
      ctx.fillText(`${editionMeta.tierBadge} • ${ps5Station}`, bx + 42, by + 118);

      if (backQrImg) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(bx + 150, by + 230, 420, 420);
        ctx.strokeStyle = '#120b1a';
        ctx.lineWidth = 4;
        ctx.strokeRect(bx + 150, by + 230, 420, 420);
        ctx.drawImage(backQrImg, bx + 170, by + 250, 380, 380);
      }

      ctx.textAlign = 'center';
      ctx.fillStyle = '#120b1a';
      ctx.font = 'bold 18px monospace';
      ctx.fillText('SCAN QR AT GAMING LAB LC-005 • CHECK-IN', bx + bw / 2, by + 695);

      ctx.textAlign = 'left';
      const rows: Array<[string, string]> = [
        ['TICKET ID', ticket.ticketId],
        ['PLAYER NAME', ticket.userName],
        ['REG NUMBER', ticket.regNumber || '—'],
        ['EMAIL ID', ticket.userEmail],
        ['SLOT & TIMING', slotSchedule],
        ['PS5 ALLOTTED', ps5Station],
      ];
      if (ticket.partnerName || ticket.partnerRegNumber) {
        rows.push([
          'PARTNER DETAILS',
          `${ticket.partnerName || 'Partner'} ${ticket.partnerRegNumber ? `(${ticket.partnerRegNumber})` : ''}`,
        ]);
      }

      rows.forEach(([lbl, val], i) => {
        const ry = by + 765 + i * 74;
        ctx.fillStyle = 'rgba(18, 11, 26, 0.65)';
        ctx.font = 'bold 14px monospace';
        ctx.fillText(lbl, bx + 48, ry);
        ctx.fillStyle = '#120b1a';
        ctx.font = '800 22px sans-serif';
        ctx.fillText(val.slice(0, 42), bx + 48, ry + 28);
      });

      const link = document.createElement('a');
      link.download = `samvitya-gta6-${ticket.ticketId.replace(/[^a-zA-Z0-9-_]/g, '')}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    } finally {
      setDownloadingPng(false);
    }
  };

  const slotTag = ticket.slotNumber
    ? `Slot #${ticket.slotNumber
        .replace(/block\s*\d+\s*[•\-–|]*\s*/gi, '')
        .replace(/^slot\s*#?/i, '')
        .trim()}`
    : 'SamVITya 26';

  const renderFrontContent = (qrImgSrc: string, interactiveOverlays: boolean) => (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={editionMeta.imageSrc}
        alt="SamVITya 2026 GTA VI Pass Artwork"
        className={styles.cardArtImg}
      />

      {qrImgSrc && (
        <div className={styles.frontQrSlot}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={qrImgSrc}
            alt={`QR Code for ${ticket.ticketId}`}
            className={styles.frontQrImg}
          />
        </div>
      )}

      <div className={styles.frontCheckInOverride}>
        <span className={styles.checkInKicker}>Check-In &bull; {slotTag}</span>
        <span className={styles.checkInDate}>{checkInDateLabel}</span>
        <div className={styles.checkInTimeRow}>
          <span className={styles.checkInTime}>{checkInTimeLabel}</span>
          <span className={styles.checkInPs5Tag}>{ps5Station}</span>
        </div>
      </div>

      <div className={styles.frontTelemetryDeck}>
        <div className={styles.frontHeaderBand}>
          <span className={styles.frontWelcome}>SamVITya 2026 &bull; VRGC Pass</span>
          <span className={styles.frontLabTag}>Gaming Lab LC-005</span>
        </div>

        <div className={styles.frontDataGrid}>
          <div className={styles.dataCell}>
            <span className={styles.dataLabel}>Player Name</span>
            <span className={styles.dataVal}>{ticket.userName}</span>
          </div>
          <div className={styles.dataCell}>
            <span className={styles.dataLabel}>Reg Number</span>
            <span className={styles.dataVal}>{ticket.regNumber || '—'}</span>
          </div>
          <div className={styles.dataCell}>
            <span className={styles.dataLabel}>Ticket ID</span>
            <span className={styles.dataVal}>{ticket.ticketId}</span>
          </div>
          <div className={styles.dataCell}>
            <span className={styles.dataLabel}>PS5 Allotted</span>
            <span className={styles.dataVal}>{ps5Station}</span>
          </div>
          <div className={`${styles.dataCell} ${styles.dataCellFull}`}>
            <span className={styles.dataLabel}>Email ID</span>
            <span className={styles.dataVal}>{ticket.userEmail}</span>
          </div>
        </div>

        <div className={styles.frontSlotBanner}>
          <div className={styles.slotBannerLeft}>
            <span className={styles.slotBannerLabel}>Slot &amp; Timing</span>
            <span className={styles.slotBannerTime}>{slotSchedule}</span>
          </div>
          <span className={styles.slotBannerPs5}>{ps5Station}</span>
        </div>

        {(ticket.partnerName || ticket.partnerRegNumber) && (
          <div className={styles.partnerStrip}>
            <div className={styles.dataCell}>
              <span className={styles.dataLabel}>Partner</span>
              <span className={styles.dataVal}>
                {ticket.partnerName || 'Duo Partner'}
                {ticket.partnerRegNumber ? ` • ${ticket.partnerRegNumber}` : ''}
              </span>
            </div>
          </div>
        )}

        <div className={styles.frontBarcodeStrip}>
          <div className={styles.barcodeBars} aria-hidden="true" />
          <span className={styles.barcodeId}>{verificationCode}</span>
        </div>
      </div>

      {interactiveOverlays && (
        <>
          <div className={styles.passLoopShine} aria-hidden="true" />
          <div className={styles.holoCursorGlare} />
        </>
      )}
    </>
  );

  const renderBackContent = (qrImgSrc: string, interactiveOverlays: boolean) => (
    <>
      <div className={styles.backSunsetHeader}>
        <div className={styles.backHeaderTop}>
          <span className={styles.backBrandTitle}>
            grand theft auto <span className={styles.backBrandRoman}>VI</span>
          </span>
          <span className={styles.backBayBadge}>{ps5Station}</span>
        </div>
        <div className={styles.backSubHeader}>
          <span>{editionMeta.tierBadge}</span>
          <span>Check-In Gate Pass</span>
        </div>
      </div>

      <div className={styles.backPaperBody}>
        <div className={styles.backQrStage}>
          {qrImgSrc && (
            <div className={styles.backQrCropBox}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={qrImgSrc}
                alt={`Large Verification QR Code for ${ticket.ticketId}`}
                className={styles.backQrImg}
              />
            </div>
          )}
          <span className={styles.backQrCaption}>
            Scan at Gaming Lab LC-005 &bull; {checkInDateLabel}
          </span>
        </div>

        <div className={styles.backPerforationLine} aria-hidden="true" />

        <div className={styles.backLedgerTable}>
          <div className={styles.backLedgerCell}>
            <span className={styles.backLabel}>Player Name</span>
            <span className={styles.backVal}>{ticket.userName}</span>
          </div>
          <div className={styles.backLedgerCell}>
            <span className={styles.backLabel}>Reg Number</span>
            <span className={styles.backVal}>{ticket.regNumber || '—'}</span>
          </div>
          <div className={styles.backLedgerCell}>
            <span className={styles.backLabel}>Ticket ID</span>
            <span className={styles.backVal}>{ticket.ticketId}</span>
          </div>
          <div className={styles.backLedgerCell}>
            <span className={styles.backLabel}>PS5 Allotted</span>
            <span className={styles.backVal}>{ps5Station}</span>
          </div>
          <div className={`${styles.backLedgerCell} ${styles.backLedgerFull}`}>
            <span className={styles.backLabel}>Email ID</span>
            <span className={styles.backVal}>{ticket.userEmail}</span>
          </div>
          <div
            className={`${styles.backLedgerCell} ${styles.backLedgerFull} ${
              !(ticket.partnerName || ticket.partnerRegNumber) ? styles.backLedgerCellLastRow : ''
            }`}
          >
            <span className={styles.backLabel}>Slot &amp; Timing</span>
            <span className={styles.backVal}>{slotSchedule}</span>
          </div>
          {(ticket.partnerName || ticket.partnerRegNumber) && (
            <div
              className={`${styles.backLedgerCell} ${styles.backLedgerFull} ${styles.backLedgerCellLastRow}`}
            >
              <span className={styles.backLabel}>Partner Details</span>
              <span className={styles.backVal}>
                {ticket.partnerName || 'Duo Partner'}
                {ticket.partnerRegNumber ? ` (${ticket.partnerRegNumber})` : ''}
              </span>
            </div>
          )}
        </div>

        <div className={styles.backBottomStub}>
          <div className={styles.frontBarcodeStrip}>
            <div className={styles.barcodeBars} aria-hidden="true" />
            <span className={styles.barcodeId}>{verificationCode}</span>
          </div>
          <span className={styles.backRulesLine}>
            Carry VIT Bhopal ID &bull; Arrive 10 mins prior &bull; VRGC SamVITya 2026
          </span>
        </div>
      </div>

      {interactiveOverlays && (
        <>
          <div className={styles.passLoopShine} aria-hidden="true" />
          <div className={styles.holoCursorGlare} />
        </>
      )}
    </>
  );

  const deckMidIdx = Math.floor(deckCount / 2);

  return (
    <div className={styles.smartTicketRoot}>
      <div className={`${styles.topBarRow} ${styles.noPrint}`}>
        <div className={styles.editionCluster}>
          <span className={styles.editionPill}>{editionMeta.tierBadge}</span>
          <span className={styles.ps5Pill}>{ps5Station}</span>
        </div>

        <div className={styles.toolbarActions}>
          <button
            type="button"
            onClick={handleFlipToggle}
            className={`${styles.controlBtn} ${isFlipped ? styles.controlBtnActive : ''}`}
          >
            {isFlipped ? 'Show Front Pass' : 'Flip for Bigger QR'}
          </button>
          <button type="button" onClick={handleReplayReveal} className={styles.controlBtn}>
            Replay Reveal
          </button>
        </div>
      </div>

      {allowSoloGenderPreview && !hasExplicitGenderOrDuo && (
        <div className={`${styles.soloEditionPicker} ${styles.noPrint}`}>
          <span className={styles.pickerLabel}>Solo Artwork Edition</span>
          <div className={styles.pickerBtns}>
            <button
              type="button"
              onClick={() => setSelectedEdition('jason')}
              className={`${styles.controlBtn} ${
                selectedEdition === 'jason' ? styles.controlBtnActive : ''
              }`}
            >
              Male Solo
            </button>
            <button
              type="button"
              onClick={() => setSelectedEdition('lucia')}
              className={`${styles.controlBtn} ${
                selectedEdition === 'lucia' ? styles.controlBtnActive : ''
              }`}
            >
              Female Solo
            </button>
          </div>
        </div>
      )}

      {/* Pass image preparation and deck reveal (canvas-free floating stage) */}
      <div className={`${styles.stageWrap} ${styles.noPrint}`}>
        {revealVisible && (
          <div className={styles.revealPanel} aria-live="polite">
            <div className={styles.revealStatus}>
              {REVEAL_STATUS_LABEL[revealPhase]}
            </div>
            {revealPhase === 'PREPARING' ? (
              <div className={styles.prepareCard} aria-hidden="true">
                <span className={styles.prepareSpinner} />
                <span>Preparing pass</span>
              </div>
            ) : (
              <div className={`${styles.deckStage} ${revealPhase === 'REVEALING' ? styles.deckSelected : ''}`} aria-label="Your pass is selected">
                {Array.from({ length: deckCount }, (_, index) => (
                  <div
                    key={`${revealKey}-${index}`}
                    className={`${styles.deckCard} ${index === deckMidIdx ? styles.deckChosen : ''}`}
                    style={{
                      '--card-offset': `${(index - deckMidIdx) * 2}px`,
                      '--card-depth': `${index * -1}px`,
                    } as React.CSSProperties}
                    aria-hidden="true"
                  >
                    {passPngs ? (
                      <span className={styles.deckPassPair}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={passPngs.front} alt="" />
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={passPngs.back} alt="" />
                      </span>
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={editionMeta.imageSrc} alt="" />
                    )}
                  </div>
                ))}
              </div>
            )}
            <button type="button" onClick={handleSkipReveal} className={styles.skipRevealBtn}>
              Skip
            </button>
          </div>
        )}

        <div className={styles.stageChamber}>
          <div
            className={`${styles.revealMotionWrap} ${revealPhase === 'COMPLETE' ? styles.ticketRevealed : styles.ticketAwaitingReveal}`}
            aria-hidden={revealPhase !== 'COMPLETE'}
          >
            <div
              className={styles.tiltRig}
              style={revealPhase === 'COMPLETE' ? tiltStyle : undefined}
              onPointerMove={revealPhase === 'COMPLETE' ? handlePointerMove : undefined}
              onPointerLeave={revealPhase === 'COMPLETE' ? handlePointerLeave : undefined}
            >
              <div
                className={`${styles.cardFlipper} ${isFlipped ? styles.cardFlipped : ''}`}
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
                    ? 'Ticket back showing large QR code. Click to flip to front.'
                    : 'Ticket front showing pass details. Click to flip to back for larger QR code.'
                }
              >
                <div className={`${styles.cardFace} ${styles.cardFrontFace}`}>
                  {renderFrontContent(qrFrontUrl, true)}
                </div>
                <div className={`${styles.cardFace} ${styles.cardBackFace}`}>
                  {renderBackContent(qrBackUrl, true)}
                </div>
              </div>
            </div>
          </div>
        </div>

        <span className={styles.flipHintCaption}>
          Tap pass to flip between front &amp; verification QR
        </span>
      </div>

      {/* 2-Page Print & Download Controls */}
      <div className={`${styles.printActionSection} ${styles.noPrint}`}>
        <div className={styles.actionRow}>
          <button type="button" onClick={() => window.print()} className={styles.btnPrimary}>
            Print 2 Pages (Front &amp; Back)
          </button>
          <button
            type="button"
            onClick={handleDownloadDualPng}
            disabled={downloadingPng}
            className={styles.btnSecondary}
          >
            {downloadingPng ? 'Preparing PNG...' : 'Download Pass PNG'}
          </button>
        </div>
      </div>

      <div id="printable-gta-ticket-pages" className={styles.printOnlyDeck}>
        <div className={styles.printSheetPage}>
          <div className={styles.printCardFrame}>{renderFrontContent(qrFrontUrl, false)}</div>
          <div className={styles.printPageFooter}>
            Page 1 of 2 &bull; Front Smart Pass ({editionMeta.tierBadge})
          </div>
        </div>

        <div className={`${styles.printSheetPage} ${styles.printSheetPageLast}`}>
          <div className={`${styles.printCardFrame} ${styles.printBackFrame}`}>
            {renderBackContent(qrBackUrl, false)}
          </div>
          <div className={styles.printPageFooter}>
            Page 2 of 2 &bull; Back Verification Pass (Large Check-In QR)
          </div>
        </div>
      </div>
    </div>
  );
};

export default Gta6SmartTicket;
