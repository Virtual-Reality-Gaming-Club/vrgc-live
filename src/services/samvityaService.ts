import {
  collection,
  query,
  where,
  getDocs,
} from 'firebase/firestore';
import { signInWithPopup, signOut } from 'firebase/auth';
import { formDb, formAuth, googleProvider } from '@/utils/firebase/client';
import {
  GeneratedGtaTicket,
  Gta6SessionSlot,
  Gta6EventMeta,
  MemberPassResult,
  PassStatusResult,
  TicketCharacterEdition,
  VrgcMemberPass,
} from '@/types/samvitya';
import {
  buildMemberQrPayload,
  buildMemberVerificationCode,
  normalizeMemberGender,
  VRGC_ASSETS_MANIFEST_URL,
  VRGC_ASSETS_RAW_BASE,
} from '@/utils/vrgcMemberPass';

function pickString(data: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const val = data[key];
    if (typeof val === 'string' && val.trim()) return val.trim();
    if (typeof val === 'number') return String(val);
  }
  return undefined;
}

function parseEdition(val: unknown): TicketCharacterEdition | undefined {
  if (typeof val !== 'string') return undefined;
  const clean = val.trim().toLowerCase();
  if (clean === 'jason' || clean === 'lucia' || clean === 'duo') return clean;
  return undefined;
}

export const SAMVITYA_BUYERS_COLLECTION = 'samvitya_passholders';
export const GTA6_TICKETS_COLLECTION = 'gta6_event_tickets';
export const GTA6_SESSIONS_COLLECTION = 'gta6_sessions';
export const EVENTS_COLLECTION = 'events';
export const MEMBERS_COLLECTION = 'members';

function getVerifiedSessionEmail(userEmail: string): string | null {
  const cleanEmail = userEmail.trim().toLowerCase();
  const activeUser = formAuth.currentUser;
  if (
    !cleanEmail ||
    !activeUser?.email ||
    !activeUser.emailVerified ||
    activeUser.email.toLowerCase() !== cleanEmail
  ) {
    return null;
  }
  return cleanEmail;
}

let cachedAssetFilesPromise: Promise<string[]> | null = null;

async function getMemberAssetManifestFiles(): Promise<string[]> {
  if (!cachedAssetFilesPromise) {
    cachedAssetFilesPromise = (async () => {
      try {
        const res = await fetch(VRGC_ASSETS_MANIFEST_URL);
        if (!res.ok) return [];
        const data = (await res.json()) as { files?: unknown };
        if (!Array.isArray(data.files)) return [];
        return data.files.filter(
          (entry): entry is string =>
            typeof entry === 'string' && /\.(webp|png|jpe?g)$/i.test(entry)
        );
      } catch {
        return [];
      }
    })();
  }
  const files = await cachedAssetFilesPromise;
  if (files.length === 0) {
    cachedAssetFilesPromise = null;
  }
  return files;
}

async function resolveMemberPhotoUrl(
  regNumber: string,
  explicitPhotoUrl?: string
): Promise<string | null> {
  const cleanRegLower = regNumber.trim().toLowerCase();
  if (cleanRegLower) {
    const files = await getMemberAssetManifestFiles();
    const matchedPath = files.find((filePath) => {
      const fileName = filePath.split('/').pop()?.toLowerCase() || '';
      const stem = fileName.replace(/\.(webp|png|jpe?g)$/i, '');
      return stem === cleanRegLower;
    });
    if (matchedPath) {
      return `${VRGC_ASSETS_RAW_BASE}/${matchedPath.replace(/^\/+/, '')}`;
    }
  }

  if (
    explicitPhotoUrl &&
    /^https?:\/\//i.test(explicitPhotoUrl.trim())
  ) {
    return explicitPhotoUrl.trim();
  }

  return null;
}

/**
 * Triggers Firebase Google Sign-In popup on vrgc-form.
 */
export async function signInWithOfficialGoogleEmail(): Promise<{
  userEmail: string;
  displayName: string;
}> {
  const result = await signInWithPopup(formAuth, googleProvider);
  const user = result.user;
  if (!user.email || !user.emailVerified) {
    throw new Error('A verified Google account email is required.');
  }

  return {
    userEmail: user.email.toLowerCase(),
    displayName: user.displayName || 'Student',
  };
}

/**
 * Signs out the current Firebase Auth session on vrgc-form.
 */
export async function signOutSamvityaSession(): Promise<void> {
  await signOut(formAuth);
}

/**
 * Loads confirmed event metadata from the live `events` collection if present.
 * Returns null when not yet published so the UI never displays fabricated dates or venues.
 */
export async function fetchGta6EventMeta(): Promise<Gta6EventMeta | null> {
  try {
    const eventsRef = collection(formDb, EVENTS_COLLECTION);
    const q = query(eventsRef, where('registrationLink', '==', '/events/gta6'));
    const snap = await getDocs(q);
    if (snap.empty) return null;

    const data = snap.docs[0].data();
    const clean = (val: unknown): string | undefined =>
      typeof val === 'string' && val.trim() && val.trim().toUpperCase() !== 'TBA'
        ? val.trim()
        : undefined;

    return {
      eventDate: clean(data?.eventDate),
      eventTime: clean(data?.eventTime),
      venue: clean(data?.venue),
      eligibilityNote: clean(data?.eligibilityNote),
      passLimitNote: clean(data?.passLimitNote),
      status: clean(data?.status),
    };
  } catch {
    return null;
  }
}

/**
 * Loads published GTA VI playing session slots from `gta6_sessions` if configured.
 * Returns an empty array if no backend session schedule is published yet.
 */
export async function fetchGta6Sessions(): Promise<Gta6SessionSlot[]> {
  try {
    const sessionsRef = collection(formDb, GTA6_SESSIONS_COLLECTION);
    const snap = await getDocs(sessionsRef);
    const slots: Gta6SessionSlot[] = [];

    snap.forEach((docSnap) => {
      const d = docSnap.data();
      if (d?.isOpen === false) return;
      if (typeof d?.label === 'string' && d.label.trim()) {
        slots.push({
          id: docSnap.id,
          label: d.label.trim(),
          timeRange: typeof d.timeRange === 'string' ? d.timeRange.trim() : undefined,
          venue: typeof d.venue === 'string' ? d.venue.trim() : undefined,
          isOpen: d.isOpen !== false,
        });
      }
    });

    return slots;
  } catch {
    return [];
  }
}

/**
 * Checks Firestore (`gta6_event_tickets` and `samvitya_passholders`) for the signed-in user.
 * Never falls back to mock records or local-only fake states.
 */
export async function checkUserPassStatus(userEmail: string): Promise<PassStatusResult> {
  const cleanEmail = getVerifiedSessionEmail(userEmail);
  if (!cleanEmail) {
    return { status: 'not_found' };
  }

  try {
    // 1. Check if a pass has already been issued in Firestore (primary or partner email)
    const ticketsRef = collection(formDb, GTA6_TICKETS_COLLECTION);
    let ticketSnap = await getDocs(query(ticketsRef, where('userEmail', '==', cleanEmail)));
    if (ticketSnap.empty) {
      ticketSnap = await getDocs(query(ticketsRef, where('partnerEmail', '==', cleanEmail)));
    }

    if (!ticketSnap.empty) {
      const docSnap = ticketSnap.docs[0];
      const data = docSnap.data() as Record<string, unknown>;
      const partnerObj =
        data.partner && typeof data.partner === 'object'
          ? (data.partner as Record<string, unknown>)
          : {};
      const issuedRaw = data.issuedAt as { toDate?: () => Date } | string | undefined;
      const ticket: GeneratedGtaTicket = {
        ticketId: pickString(data, ['ticketId']) || docSnap.id,
        userEmail: pickString(data, ['userEmail', 'email']) || cleanEmail,
        userName: pickString(data, ['userName', 'name']) || 'Student',
        regNumber: pickString(data, ['regNumber', 'regNo']) || '',
        gender: pickString(data, ['gender', 'customerGender']),
        vtopTransactionId: pickString(data, ['vtopTransactionId']),
        eventTitle: pickString(data, ['eventTitle']) || 'GTA VI — SamVITya 2026',
        venue: pickString(data, ['venue', 'location']),
        issuedAt:
          typeof issuedRaw === 'object' && issuedRaw?.toDate
            ? issuedRaw.toDate().toISOString()
            : typeof issuedRaw === 'string'
            ? issuedRaw
            : new Date().toISOString(),
        slotNumber: pickString(data, ['slotNumber', 'slotNo']),
        slotDate: pickString(data, ['slotDate', 'date']),
        slotTime: pickString(data, ['slotTime', 'timeSlot', 'timing']),
        slotType: pickString(data, ['slotType', 'passType', 'category']),
        category: pickString(data, ['category', 'passType', 'slotType']),
        ps5Allotted: pickString(data, ['ps5Allotted', 'ps5Station', 'ps5', 'consoleId']),
        partnerName:
          pickString(data, ['partnerName']) || pickString(partnerObj, ['name', 'userName']),
        partnerRegNumber:
          pickString(data, ['partnerRegNumber', 'partnerRegNo']) ||
          pickString(partnerObj, ['regNumber', 'regNo']),
        partnerEmail:
          pickString(data, ['partnerEmail']) || pickString(partnerObj, ['email', 'userEmail']),
        characterTheme: parseEdition(data.characterTheme),
        qrPayload: pickString(data, ['qrPayload']),
        verificationCode: pickString(data, ['verificationCode']),
      };
      return { status: 'issued', ticket };
    }

    // 2. Check if the user has a verified passholder entry in Firestore (primary or partner email, or extracted VIT regNo)
    const buyersRef = collection(formDb, SAMVITYA_BUYERS_COLLECTION);
    let buyerSnap = await getDocs(query(buyersRef, where('email', '==', cleanEmail)));
    if (buyerSnap.empty) {
      buyerSnap = await getDocs(query(buyersRef, where('partnerEmail', '==', cleanEmail)));
    }
    if (buyerSnap.empty) {
      const regMatch = cleanEmail.match(/(\d{2}[a-z]{3}\d{4,5})@/i);
      if (regMatch) {
        const extractedReg = regMatch[1].toUpperCase();
        buyerSnap = await getDocs(query(buyersRef, where('regNumber', '==', extractedReg)));
        if (buyerSnap.empty) {
          buyerSnap = await getDocs(query(buyersRef, where('partnerRegNumber', '==', extractedReg)));
        }
      }
    }

    if (!buyerSnap.empty) {
      const docData = buyerSnap.docs[0].data() as Record<string, unknown>;
      const partnerObj =
        docData.partner && typeof docData.partner === 'object'
          ? (docData.partner as Record<string, unknown>)
          : {};
      return {
        status: 'eligible',
        passHolder: {
          email: pickString(docData, ['email', 'userEmail']) || cleanEmail,
          name: pickString(docData, ['name', 'userName']) || 'Student',
          regNumber: pickString(docData, ['regNumber', 'regNo']) || '',
          gender: pickString(docData, ['gender', 'customerGender']),
          vtopTransactionId: pickString(docData, ['vtopTransactionId']),
          passType: pickString(docData, ['passType', 'slotType', 'category']),
          slotNumber: pickString(docData, ['slotNumber', 'slotNo']),
          slotDate: pickString(docData, ['slotDate', 'date']),
          slotTime: pickString(docData, ['slotTime', 'timeSlot', 'timing']),
          slotType: pickString(docData, ['slotType', 'passType', 'category']),
          ps5Allotted: pickString(docData, ['ps5Allotted', 'ps5Station', 'ps5', 'consoleId']),
          partnerName:
            pickString(docData, ['partnerName']) || pickString(partnerObj, ['name', 'userName']),
          partnerRegNumber:
            pickString(docData, ['partnerRegNumber', 'partnerRegNo']) ||
            pickString(partnerObj, ['regNumber', 'regNo']),
          partnerEmail:
            pickString(docData, ['partnerEmail']) || pickString(partnerObj, ['email', 'userEmail']),
          characterTheme: parseEdition(docData.characterTheme),
        },
      };
    }

    return { status: 'not_found' };
  } catch {
    return { status: 'unavailable', error: 'Unable to reach the pass verification service.' };
  }
}

/**
 * Checks vrgc-form Firestore `members` collection for the signed-in Google account.
 * Rejects blocked records and resolves member portrait from VRGCassets manifest.
 */
export async function checkMemberPassStatus(userEmail: string): Promise<MemberPassResult> {
  const cleanEmail = getVerifiedSessionEmail(userEmail);
  if (!cleanEmail) {
    return { status: 'not_found' };
  }

  try {
    const membersRef = collection(formDb, MEMBERS_COLLECTION);
    const exactQuery = query(membersRef, where('email', '==', cleanEmail));
    const exactSnap = await getDocs(exactQuery);

    let matchedData: Record<string, unknown> | null = exactSnap.empty
      ? null
      : (exactSnap.docs[0].data() as Record<string, unknown>);

    // Case-insensitive fallback over the club members table when Firestore casing differs
    if (!matchedData) {
      const allMembersSnap = await getDocs(membersRef);
      const caseMatch = allMembersSnap.docs.find((docItem) => {
        const docEmail = pickString(docItem.data() as Record<string, unknown>, [
          'email',
          'userEmail',
        ]);
        return docEmail?.toLowerCase() === cleanEmail;
      });
      if (caseMatch) {
        matchedData = caseMatch.data() as Record<string, unknown>;
      }
    }

    if (!matchedData) {
      return { status: 'not_found' };
    }

    if (matchedData.isBlocked === true) {
      return {
        status: 'blocked',
        email: cleanEmail,
        reason: pickString(matchedData, ['blockReason', 'blockedReason']),
      };
    }

    const registrationNumber = (
      pickString(matchedData, ['registrationNumber', 'regNumber', 'regNo']) || ''
    ).toUpperCase();
    const name = pickString(matchedData, ['name', 'fullName', 'userName']) || 'VRGC Member';
    const email = pickString(matchedData, ['email', 'userEmail']) || cleanEmail;
    const team = pickString(matchedData, ['team', 'Team']) || 'VRGC Core';
    const position = pickString(matchedData, ['position', 'Position', 'role']) || 'Member';
    const gender = normalizeMemberGender(matchedData.gender ?? matchedData.Gender);
    const explicitPhotoUrl = pickString(matchedData, ['photoUrl', 'avatarUrl']);
    const photoUrl = await resolveMemberPhotoUrl(registrationNumber, explicitPhotoUrl);
    const verificationCode = buildMemberVerificationCode(registrationNumber);
    const issuedRaw = matchedData.updatedAt ?? matchedData.createdAt;
    const issuedAt =
      issuedRaw &&
      typeof (issuedRaw as { toDate?: () => Date }).toDate === 'function'
        ? (issuedRaw as { toDate: () => Date }).toDate().toISOString()
        : new Date().toISOString();

    const member: VrgcMemberPass = {
      registrationNumber,
      name,
      email,
      team,
      position,
      gender,
      photoUrl,
      isBlocked: false,
      issuedAt,
      verificationCode,
      qrPayload: buildMemberQrPayload({ registrationNumber }),
    };

    return { status: 'found', member };
  } catch {
    return {
      status: 'unavailable',
      error: 'Unable to reach the VRGC members registry right now.',
    };
  }
}
