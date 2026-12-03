import { GeneratedGtaTicket, Gta6EventMeta, PassStatusResult, TicketCharacterEdition } from '@/types/samvitya';

export interface TicketEditionConfig {
  id: TicketCharacterEdition;
  characterLabel: string;
  tierBadge: string;
  imageSrc: string;
}

export const TICKET_EDITIONS: Record<TicketCharacterEdition, TicketEditionConfig> = {
  jason: {
    id: 'jason',
    characterLabel: 'Jason Duval',
    tierBadge: 'SOLO • MALE PASS',
    imageSrc: '/gta6/tickets/jason.webp',
  },
  lucia: {
    id: 'lucia',
    characterLabel: 'Lucia Caminos',
    tierBadge: 'SOLO • FEMALE PASS',
    imageSrc: '/gta6/tickets/lucia.webp',
  },
  duo: {
    id: 'duo',
    characterLabel: 'Lucia & Jason',
    tierBadge: 'DUO / DOUBLE RUN PASS',
    imageSrc: '/gta6/tickets/duo.webp',
  },
};

export const PS5_STATIONS = ['PS5-A', 'PS5-B', 'PS5-C', 'PS5-D'] as const;

export function resolveTicketEdition(ticket: GeneratedGtaTicket): TicketCharacterEdition {
  const modeStr = `${ticket.slotType || ''} ${ticket.category || ''} ${ticket.slotTime || ''}`;
  if (
    ticket.characterTheme === 'duo' ||
    /duo|double/i.test(modeStr) ||
    Boolean(ticket.partnerName || ticket.partnerRegNumber)
  ) {
    return 'duo';
  }

  if (ticket.characterTheme === 'lucia' || /^(f|female|woman)/i.test(ticket.gender || '')) {
    return 'lucia';
  }

  return 'jason';
}

export function normalizePs5Station(raw?: string): string {
  if (!raw) return 'PS5-A';
  const trimmed = raw.trim().toUpperCase();
  if (/^PS5-[A-D]$/.test(trimmed)) return trimmed;
  if (/^[A-D]$/.test(trimmed)) return `PS5-${trimmed}`;
  return trimmed;
}

export function formatSlotSchedule(ticket: GeneratedGtaTicket): string {
  const parts: string[] = [];
  if (ticket.slotNumber) {
    const cleanNum = ticket.slotNumber
      .replace(/block\s*\d+\s*[•\-–|]*\s*/gi, '')
      .replace(/^slot\s*#?/i, '')
      .trim();
    if (cleanNum) parts.push(`Slot #${cleanNum}`);
  }
  if (ticket.slotDate) {
    parts.push(ticket.slotDate);
  }
  if (ticket.slotTime) {
    parts.push(ticket.slotTime);
  }
  return parts.length > 0 ? parts.join(' • ') : '4th – 6th Dec • Assigned at Check-In';
}

export function buildTicketQrPayload(ticket: GeneratedGtaTicket): string {
  if (ticket.qrPayload) return ticket.qrPayload;
  return JSON.stringify({
    ticketId: ticket.ticketId,
    name: ticket.userName,
    reg: ticket.regNumber,
    email: ticket.userEmail,
    slot: formatSlotSchedule(ticket),
    ps5: normalizePs5Station(ticket.ps5Allotted),
    partner: ticket.partnerName || undefined,
    code: ticket.verificationCode || ticket.ticketId,
    event: 'GTA6_SAMVITYA_2026',
  });
}

export function deriveDisplayTicket(
  passStatus: PassStatusResult | null,
  eventMeta: Gta6EventMeta | null
): GeneratedGtaTicket | null {
  if (!passStatus) return null;

  if (passStatus.status === 'issued') {
    return {
      ...passStatus.ticket,
      venue: passStatus.ticket.venue || eventMeta?.venue || 'Gaming Lab LC-005',
      ps5Allotted: passStatus.ticket.ps5Allotted || 'PS5-A',
    };
  }

  if (passStatus.status === 'eligible') {
    const holder = passStatus.passHolder;
    return {
      ticketId: holder.vtopTransactionId || 'SAMVITYA-VERIFIED',
      userEmail: holder.email,
      userName: holder.name,
      regNumber: holder.regNumber || holder.email,
      gender: holder.gender,
      vtopTransactionId: holder.vtopTransactionId || 'VTOP Verified',
      eventTitle: 'Grand Theft Auto VI — SamVITya 2026',
      venue: eventMeta?.venue || 'Gaming Lab LC-005',
      issuedAt: new Date().toISOString(),
      slotNumber: holder.slotNumber,
      slotDate: holder.slotDate || eventMeta?.eventDate || '4th – 6th Dec 2026',
      slotTime: holder.slotTime || eventMeta?.eventTime || 'Assigned at venue check-in',
      slotType: holder.slotType || holder.passType,
      category: holder.passType,
      ps5Allotted: holder.ps5Allotted || 'PS5-A',
      partnerName: holder.partnerName,
      partnerRegNumber: holder.partnerRegNumber,
      partnerEmail: holder.partnerEmail,
      characterTheme: holder.characterTheme,
      verificationCode:
        holder.regNumber || holder.vtopTransactionId || holder.email.toUpperCase(),
      qrPayload: JSON.stringify({
        id: holder.vtopTransactionId || 'SAMVITYA',
        name: holder.name,
        reg: holder.regNumber || holder.email,
        ps5: normalizePs5Station(holder.ps5Allotted),
        event: 'GTA6_SAMVITYA_2026',
      }),
    };
  }

  return null;
}
