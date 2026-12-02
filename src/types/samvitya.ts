export type TicketCharacterEdition = 'jason' | 'lucia' | 'duo';

export interface SamvityaPassHolder {
  email: string;
  name: string;
  regNumber: string;
  gender?: string;
  vtopTransactionId?: string;
  passType?: string;
  slotNumber?: string;
  slotDate?: string;
  slotTime?: string;
  slotType?: string;
  ps5Allotted?: string;
  partnerName?: string;
  partnerRegNumber?: string;
  partnerEmail?: string;
  characterTheme?: TicketCharacterEdition;
}

export interface GeneratedGtaTicket {
  ticketId: string;
  userEmail: string;
  userName: string;
  regNumber: string;
  gender?: string;
  vtopTransactionId?: string;
  eventTitle: string;
  venue?: string;
  issuedAt: string;
  slotNumber?: string;
  slotDate?: string;
  slotTime?: string;
  slotType?: string;
  category?: string;
  ps5Allotted?: string;
  partnerName?: string;
  partnerRegNumber?: string;
  partnerEmail?: string;
  characterTheme?: TicketCharacterEdition;
  qrPayload?: string;
  verificationCode?: string;
}

export interface Gta6SessionSlot {
  id: string;
  label: string;
  timeRange?: string;
  venue?: string;
  isOpen?: boolean;
}

export interface Gta6EventMeta {
  eventDate?: string;
  eventTime?: string;
  venue?: string;
  eligibilityNote?: string;
  passLimitNote?: string;
  status?: string;
}

export type PassStatusResult =
  | { status: 'issued'; ticket: GeneratedGtaTicket }
  | { status: 'eligible'; passHolder: SamvityaPassHolder }
  | { status: 'not_found' }
  | { status: 'unavailable'; error: string };

export type MemberGender = 'Male' | 'Female';

export interface VrgcMemberPass {
  registrationNumber: string;
  name: string;
  email: string;
  team: string;
  position: string;
  gender: MemberGender;
  photoUrl: string | null;
  isBlocked?: boolean;
  issuedAt: string;
  verificationCode: string;
  qrPayload: string;
}

export type MemberPassResult =
  | { status: 'found'; member: VrgcMemberPass }
  | { status: 'blocked'; email: string; reason?: string }
  | { status: 'not_found' }
  | { status: 'unavailable'; error: string };

// Retained only for explicit reference; not used as a production fallback
export const MOCK_SAMVITYA_BUYERS: SamvityaPassHolder[] = [];

