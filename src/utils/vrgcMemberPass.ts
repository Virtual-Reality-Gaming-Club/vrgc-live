import QRCode from 'qrcode';
import { MemberGender, VrgcMemberPass } from '@/types/samvitya';

export const VRGC_ASSETS_RAW_BASE =
  'https://raw.githubusercontent.com/VRGC-vit/VRGCassets/main';
export const VRGC_ASSETS_MANIFEST_URL = `${VRGC_ASSETS_RAW_BASE}/manifest.json`;
export const VRGC_MEMBER_CARD_BASE_URL = 'https://vrgcforms.vercel.app/card';

export const MEMBER_CARD_ASSETS = {
  maleFront: '/gta6/tickets/member-male.webp',
  femaleFront: '/gta6/tickets/member-female.webp',
  back: '/gta6/tickets/member-back.webp',
  fallbackAvatar: '/gta6/gta6_official_logo.png',
} as const;

export const CARD_PIXEL_WIDTH = 840;
export const CARD_PIXEL_HEIGHT = 1560;
const CARD_CORNER_RADIUS = 44;

export function normalizeMemberGender(raw?: unknown): MemberGender {
  if (typeof raw === 'string' && raw.trim().toLowerCase() === 'female') {
    return 'Female';
  }
  return 'Male';
}

export function resolveMemberFrontImage(gender: MemberGender): string {
  return gender === 'Female'
    ? MEMBER_CARD_ASSETS.femaleFront
    : MEMBER_CARD_ASSETS.maleFront;
}

export function buildMemberVerificationCode(regNumber: string): string {
  const cleanReg = regNumber.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!cleanReg) return 'VRGC-MEM-VERIFIED';
  return `VRGC-${cleanReg}`;
}

export function buildMemberQrPayload(
  member: Pick<VrgcMemberPass, 'registrationNumber'>
): string {
  const cleanReg = member.registrationNumber.trim().toUpperCase();
  if (!cleanReg) return `${VRGC_MEMBER_CARD_BASE_URL}/`;
  return `${VRGC_MEMBER_CARD_BASE_URL}/${encodeURIComponent(cleanReg)}`;
}

export interface BakedMemberPassAssets {
  frontUrl: string;
  backUrl: string;
  usedFallbackAvatar: boolean;
  key: string;
}

function loadCanvasImage(src: string, useCors: boolean): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (useCors) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load ${src}`));
    img.src = src;
  });
}

function fitTextSingleLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxPx: number,
  minPx: number,
  fontWeight: number,
  fontFamily: string
): void {
  let size = maxPx;
  while (size > minPx) {
    ctx.font = `${fontWeight} ${size}px ${fontFamily}`;
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 0.5;
  }
  ctx.font = `${fontWeight} ${size}px ${fontFamily}`;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function canvasToObjectUrl(canvas: HTMLCanvasElement): Promise<string> {
  return new Promise((resolve) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(URL.createObjectURL(blob));
        } else {
          resolve(canvas.toDataURL('image/png'));
        }
      },
      'image/png'
    );
  });
}

async function decodeImageUrl(url: string): Promise<void> {
  const img = new Image();
  img.src = url;
  if (typeof img.decode === 'function') {
    await img.decode().catch(() => {});
  } else {
    await loadCanvasImage(url, false).catch(() => {});
  }
}

/**
 * Generates composite Front & Back member pass PNGs once (Front details aligned
 * below labels; Back keeping the uploaded template pure with photo/GTA VI avatar
 * in the placeholder box and small QR at bottom-left) and pre-decodes both.
 */
export async function bakeMemberPassAssets(
  member: VrgcMemberPass
): Promise<BakedMemberPassAssets> {
  const w = CARD_PIXEL_WIDTH;
  const h = CARD_PIXEL_HEIGHT;

  const frontCanvas = document.createElement('canvas');
  frontCanvas.width = w;
  frontCanvas.height = h;
  const fctx = frontCanvas.getContext('2d');

  const backCanvas = document.createElement('canvas');
  backCanvas.width = w;
  backCanvas.height = h;
  const bctx = backCanvas.getContext('2d');

  if (!fctx || !bctx) {
    throw new Error('Canvas 2D context unavailable');
  }

  const frontTemplateSrc = resolveMemberFrontImage(member.gender);
  const qrPromise = QRCode.toDataURL(member.qrPayload, {
    errorCorrectionLevel: 'M',
    margin: 1,
    width: 240,
    color: { dark: '#0f0b18', light: '#ffffff' },
  });

  const [frontTemplate, backTemplate, qrDataUrl] = await Promise.all([
    loadCanvasImage(frontTemplateSrc, false),
    loadCanvasImage(MEMBER_CARD_ASSETS.back, false),
    qrPromise,
  ]);

  const sansFamily = `'Space Grotesk', 'Inter', system-ui, sans-serif`;
  const monoFamily = `'JetBrains Mono', 'Fira Code', ui-monospace, monospace`;

  // ── 1. FRONT COMPOSITE PNG ──
  fctx.save();
  drawRoundedRectPath(fctx, 0, 0, w, h, CARD_CORNER_RADIUS);
  fctx.clip();
  fctx.drawImage(frontTemplate, 0, 0, w, h);

  const leftX = 34;
  const rightX = 444;

  fctx.fillStyle = '#151015';
  fctx.textBaseline = 'top';
  fctx.textAlign = 'left';

  // Row 1: NAME | REGISTRATION NUMBER (labels at y=1162..1180)
  fitTextSingleLine(fctx, member.name, 392, 27, 17, 700, sansFamily);
  fctx.fillText(member.name, leftX, 1188, 392);

  fitTextSingleLine(fctx, member.registrationNumber, 364, 26, 17, 700, monoFamily);
  fctx.fillText(member.registrationNumber, rightX, 1188, 364);

  // Row 2: EMAIL | TEAM NAME (labels at y=1240..1258; POSITION at y=1302)
  fitTextSingleLine(fctx, member.email, 394, 22, 13, 600, sansFamily);
  fctx.fillText(member.email, leftX, 1264, 394);

  fitTextSingleLine(fctx, member.team, 364, 25, 16, 700, sansFamily);
  fctx.fillText(member.team, rightX, 1264, 364);

  // Row 3: POSITION (label at y=1302..1320)
  fitTextSingleLine(fctx, member.position, 440, 27, 17, 700, sansFamily);
  fctx.fillText(member.position, leftX, 1328, 440);
  fctx.restore();

  // ── 2. BACK COMPOSITE PNG (placeholder portrait/avatar + small bottom-left QR) ──
  bctx.save();
  drawRoundedRectPath(bctx, 0, 0, w, h, CARD_CORNER_RADIUS);
  bctx.clip();
  bctx.drawImage(backTemplate, 0, 0, w, h);

  // White-bordered rounded placeholder box on member-back.webp (840x1560)
  const boxX = 93;
  const boxY = 384;
  const boxW = 654;
  const boxH = 830;

  bctx.save();
  drawRoundedRectPath(bctx, boxX, boxY, boxW, boxH, 52);
  bctx.clip();

  const backdropGrad = bctx.createRadialGradient(
    boxX + boxW / 2,
    boxY + boxH * 0.44,
    40,
    boxX + boxW / 2,
    boxY + boxH * 0.5,
    boxH * 0.72
  );
  backdropGrad.addColorStop(0, 'rgba(255, 118, 178, 0.24)');
  backdropGrad.addColorStop(0.55, 'rgba(96, 68, 198, 0.44)');
  backdropGrad.addColorStop(1, 'rgba(13, 14, 34, 0.90)');
  bctx.fillStyle = backdropGrad;
  bctx.fillRect(boxX, boxY, boxW, boxH);

  let usedFallbackAvatar = true;
  if (member.photoUrl) {
    try {
      const portraitImg = await loadCanvasImage(member.photoUrl, true);
      const scale = Math.max(boxW / portraitImg.width, boxH / portraitImg.height);
      const drawW = portraitImg.width * scale;
      const drawH = portraitImg.height * scale;
      const drawX = boxX + (boxW - drawW) / 2;
      const drawY = boxY + (boxH - drawH) * 0.18;
      bctx.drawImage(portraitImg, drawX, drawY, drawW, drawH);
      usedFallbackAvatar = false;
    } catch {
      usedFallbackAvatar = true;
    }
  }

  if (usedFallbackAvatar) {
    try {
      const logoImg = await loadCanvasImage(MEMBER_CARD_ASSETS.fallbackAvatar, false);
      const targetW = boxW * 0.62;
      const targetH = (logoImg.height / logoImg.width) * targetW;
      bctx.drawImage(
        logoImg,
        boxX + (boxW - targetW) / 2,
        boxY + (boxH - targetH) / 2,
        targetW,
        targetH
      );
    } catch {
      // Ignore if fallback logo failed to load
    }
  }
  bctx.restore();

  // Small crisp QR at bottom-left of back panel
  const qrOuterSize = 186;
  const qrPad = 12;
  const qrX = 72;
  const qrY = h - 54 - qrOuterSize;

  bctx.save();
  bctx.shadowColor = 'rgba(0, 0, 0, 0.36)';
  bctx.shadowBlur = 18;
  bctx.shadowOffsetY = 6;
  drawRoundedRectPath(bctx, qrX, qrY, qrOuterSize, qrOuterSize, 16);
  bctx.fillStyle = '#ffffff';
  bctx.fill();
  bctx.restore();

  drawRoundedRectPath(bctx, qrX, qrY, qrOuterSize, qrOuterSize, 16);
  bctx.strokeStyle = 'rgba(15, 11, 24, 0.18)';
  bctx.lineWidth = 2;
  bctx.stroke();

  try {
    const qrImg = await loadCanvasImage(qrDataUrl, false);
    bctx.drawImage(
      qrImg,
      qrX + qrPad,
      qrY + qrPad,
      qrOuterSize - qrPad * 2,
      qrOuterSize - qrPad * 2
    );
  } catch {
    // Ignore if QR image failed
  }

  bctx.restore();

  const [frontUrl, backUrl] = await Promise.all([
    canvasToObjectUrl(frontCanvas),
    canvasToObjectUrl(backCanvas),
  ]);

  await Promise.all([decodeImageUrl(frontUrl), decodeImageUrl(backUrl)]);

  return {
    frontUrl,
    backUrl,
    usedFallbackAvatar,
    key: `${member.registrationNumber}|${member.gender}|${member.photoUrl || 'avatar'}|${member.qrPayload}`,
  };
}

/**
 * Combines the already-baked Front & Back PNG URLs side-by-side into one downloadable PNG.
 */
export async function exportCombinedBakedPassPng(
  frontUrl: string,
  backUrl: string,
  registrationNumber: string
): Promise<void> {
  const gap = 48;
  const pad = 40;
  const canvas = document.createElement('canvas');
  canvas.width = CARD_PIXEL_WIDTH * 2 + gap + pad * 2;
  canvas.height = CARD_PIXEL_HEIGHT + pad * 2;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#09070f';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const [frontImg, backImg] = await Promise.all([
    loadCanvasImage(frontUrl, false),
    loadCanvasImage(backUrl, false),
  ]);

  ctx.drawImage(frontImg, pad, pad, CARD_PIXEL_WIDTH, CARD_PIXEL_HEIGHT);
  ctx.drawImage(backImg, pad + CARD_PIXEL_WIDTH + gap, pad, CARD_PIXEL_WIDTH, CARD_PIXEL_HEIGHT);

  const safeReg = (registrationNumber || 'member').replace(/[^a-z0-9]/gi, '-');
  const link = document.createElement('a');
  link.download = `VRGC-Member-Pass-${safeReg}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
