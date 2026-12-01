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
    const cleanNum = ticket.slotNumber.replace(/^slot\s*#?/i, '').trim();
    parts.push(`Slot #${cleanNum}`);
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

/**
 * Sample tickets strictly for local UI testing on /events/gta6/ticket in development builds.
 * Never returned by Firestore queries or used in production auth flows.
 */
export const MOCK_TEST_TICKETS: Record<TicketCharacterEdition, GeneratedGtaTicket> =
  process.env.NODE_ENV === 'development'
    ? {
        jason: {
          ticketId: 'SAM26-GTA6-0412',
          userName: 'Aarav Sharma',
          regNumber: '24BCE10482',
          userEmail: 'aarav.24bce10482@vitbhopal.ac.in',
          gender: 'male',
          vtopTransactionId: 'VTOP992841',
          eventTitle: 'Grand Theft Auto VI — SamVITya 2026',
          venue: 'Gaming Lab LC-005',
          issuedAt: '2026-12-01T10:30:00+05:30',
          slotNumber: '04',
          slotDate: '4 Dec 2026',
          slotTime: '10:00 AM – 10:35 AM',
          slotType: 'solo',
          category: 'Solo (35 min)',
          ps5Allotted: 'PS5-A',
          characterTheme: 'jason',
          verificationCode: 'LC05-0412-JA',
        },
        lucia: {
          ticketId: 'SAM26-GTA6-0789',
          userName: 'Ananya Verma',
          regNumber: '24BCG10219',
          userEmail: 'ananya.24bcg10219@vitbhopal.ac.in',
          gender: 'female',
          vtopTransactionId: 'VTOP884120',
          eventTitle: 'Grand Theft Auto VI — SamVITya 2026',
          venue: 'Gaming Lab LC-005',
          issuedAt: '2026-12-01T10:30:00+05:30',
          slotNumber: '09',
          slotDate: '5 Dec 2026',
          slotTime: '02:15 PM – 02:50 PM',
          slotType: 'solo',
          category: 'Solo (35 min)',
          ps5Allotted: 'PS5-C',
          characterTheme: 'lucia',
          verificationCode: 'LC05-0789-LU',
        },
        duo: {
          ticketId: 'SAM26-GTA6-1104',
          userName: 'Rohan Nair',
          regNumber: '23BCE11094',
          userEmail: 'rohan.23bce11094@vitbhopal.ac.in',
          gender: 'male',
          vtopTransactionId: 'VTOP775390',
          eventTitle: 'Grand Theft Auto VI — SamVITya 2026',
          venue: 'Gaming Lab LC-005',
          issuedAt: '2026-12-01T10:30:00+05:30',
          slotNumber: '14',
          slotDate: '6 Dec 2026',
          slotTime: '04:00 PM – 05:20 PM',
          slotType: 'double_run',
          category: 'Double Run (80 min)',
          ps5Allotted: 'PS5-D',
          partnerName: 'Meera Kapoor',
          partnerRegNumber: '23BCG10347',
          partnerEmail: 'meera.23bcg10347@vitbhopal.ac.in',
          characterTheme: 'duo',
          verificationCode: 'LC05-1104-DR',
        },
      }
    : ({} as Record<TicketCharacterEdition, GeneratedGtaTicket>);
