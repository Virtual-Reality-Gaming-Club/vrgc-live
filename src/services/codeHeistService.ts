import { collection, getDocs, query, where } from 'firebase/firestore';
import { formAuth, formDb } from '@/utils/firebase/client';
import {
  CodeHeistRegistration,
  CodeHeistSquadAllotment,
} from '@/types/codeHeist';

function getVerifiedSessionEmail(expectedEmail?: string): string | null {
  const activeUser = formAuth.currentUser;
  if (!activeUser?.email || !activeUser.emailVerified) {
    return null;
  }
  const verified = activeUser.email.trim().toLowerCase();
  if (expectedEmail && expectedEmail.trim().toLowerCase() !== verified) {
    return null;
  }
  return verified;
}

/**
 * Looks up a Code Heist registration strictly for the currently verified
 * Firebase Google user (`code_heist_passholders`).
 */
export async function fetchCodeHeistRegistration(
  email: string
): Promise<CodeHeistRegistration | null> {
  const cleanEmail = getVerifiedSessionEmail(email);
  if (!cleanEmail) return null;

  try {
    const colRef = collection(formDb, 'code_heist_passholders');
    const q = query(colRef, where('leaderEmail', '==', cleanEmail));
    const snap = await getDocs(q);

    if (!snap.empty) {
      const docData = snap.docs[0].data() as CodeHeistRegistration;
      return {
        ...docData,
        ticketId: docData.ticketId || snap.docs[0].id,
      };
    }

    // Check if the verified user is listed inside a Duo/Squad members array
    const allSnap = await getDocs(colRef);
    for (const d of allSnap.docs) {
      const data = d.data() as CodeHeistRegistration;
      const inMembers = data.members?.some(
        (m) => m.email?.trim().toLowerCase() === cleanEmail
      );
      if (inMembers) {
        return {
          ...data,
          ticketId: data.ticketId || d.id,
        };
      }
    }
  } catch (err) {
    console.warn('Code Heist Firestore lookup failed:', err);
  }

  return null;
}

/**
 * Looks up the post-attendance allotted squad strictly for the signed-in
 * verified user's email or their verified registration identifier.
 */
export async function fetchAllottedSquad(
  identifier: string,
  allowedIdentifiers: string[] = []
): Promise<CodeHeistSquadAllotment | null> {
  const verifiedEmail = getVerifiedSessionEmail();
  if (!verifiedEmail) return null;

  const needle = identifier.trim().toLowerCase();
  if (!needle) return null;

  const allowedSet = new Set(
    [verifiedEmail, ...allowedIdentifiers]
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean)
  );
  if (!allowedSet.has(needle)) {
    return null;
  }

  try {
    const colRef = collection(formDb, 'code_heist_squads');
    const snap = await getDocs(colRef);
    for (const d of snap.docs) {
      const squad = d.data() as CodeHeistSquadAllotment;
      const memberInSquad = squad.members?.some(
        (m) => m.email?.trim().toLowerCase() === verifiedEmail
      );
      const matchesNeedle = squad.members?.some(
        (m) =>
          m.email?.trim().toLowerCase() === needle ||
          m.regNumber?.trim().toLowerCase() === needle
      );
      if (memberInSquad && matchesNeedle) {
        return { ...squad, squadId: squad.squadId || d.id };
      }
    }
  } catch (err) {
    console.warn('Squad allotment lookup failed:', err);
  }

  return null;
}
