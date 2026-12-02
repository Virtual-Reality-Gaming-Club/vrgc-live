import crypto from 'crypto';
import type { NextApiRequest, NextApiResponse } from 'next';
import {
  saveFixture,
  getFixtures,
  getFixtureById,
  deleteFixture,
  FixtureTournament,
} from '@/services/fixturesService';

const VALID_DOC_ID = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_PAYLOAD_BYTES = 120_000;

function isAuthorizedAdmin(req: NextApiRequest): boolean {
  const secret = process.env.FIXTURES_ADMIN_SECRET;
  const headerVal = req.headers['x-admin-secret'];
  if (!secret || typeof headerVal !== 'string') return false;
  const expected = Buffer.from(secret);
  const provided = Buffer.from(headerVal);
  if (expected.length !== provided.length) return false;
  return crypto.timingSafeEqual(expected, provided);
}

function sanitizeFixtureBody(raw: unknown): Omit<FixtureTournament, 'id'> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const body = raw as Record<string, unknown>;
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : '';
  const gameTitle =
    typeof body.gameTitle === 'string' ? body.gameTitle.trim().slice(0, 80) : '';
  const gameType = body.gameType;
  if (!name || (gameType !== 'bracket' && gameType !== 'points')) {
    return null;
  }

  const teams = Array.isArray(body.teams)
    ? body.teams
        .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
        .slice(0, 128)
        .map((t) => t.trim().slice(0, 80))
    : [];

  return {
    name,
    gameTitle: gameTitle || 'Tournament',
    gameType,
    bracketType:
      body.bracketType === 'single' ||
      body.bracketType === 'double' ||
      body.bracketType === 'round-robin'
        ? body.bracketType
        : undefined,
    bestOf: typeof body.bestOf === 'number' && Number.isFinite(body.bestOf) ? body.bestOf : undefined,
    prizePool:
      typeof body.prizePool === 'string' ? body.prizePool.trim().slice(0, 80) : undefined,
    organizer:
      typeof body.organizer === 'string' ? body.organizer.trim().slice(0, 80) : undefined,
    venue: body.venue === 'online' || body.venue === 'lan' ? body.venue : undefined,
    teams,
    rounds: Array.isArray(body.rounds) ? body.rounds.slice(0, 32) : undefined,
    pointsTable: Array.isArray(body.pointsTable)
      ? body.pointsTable.slice(0, 128)
      : undefined,
    placementPoints: Array.isArray(body.placementPoints)
      ? body.placementPoints.slice(0, 32)
      : undefined,
    killPts:
      typeof body.killPts === 'number' && Number.isFinite(body.killPts)
        ? body.killPts
        : undefined,
    killCap:
      typeof body.killCap === 'number' && Number.isFinite(body.killCap)
        ? body.killCap
        : undefined,
    wwcdOn: typeof body.wwcdOn === 'boolean' ? body.wwcdOn : undefined,
    wwcdBonus:
      typeof body.wwcdBonus === 'number' && Number.isFinite(body.wwcdBonus)
        ? body.wwcdBonus
        : undefined,
  };
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const { method } = req;
  const { id } = req.query;

  if (id !== undefined && (typeof id !== 'string' || !VALID_DOC_ID.test(id))) {
    return res.status(400).json({ success: false, message: 'Invalid fixture identifier' });
  }

  try {
    switch (method) {
      case 'GET':
        if (id) {
          const fixture = await getFixtureById(id);
          if (!fixture) {
            return res.status(404).json({ success: false, message: 'Fixture not found' });
          }
          return res.status(200).json({ success: true, data: fixture });
        } else {
          const fixtures = await getFixtures();
          return res.status(200).json({ success: true, data: fixtures });
        }

      case 'POST': {
        const serializedLength = JSON.stringify(req.body ?? {}).length;
        if (serializedLength > MAX_PAYLOAD_BYTES) {
          return res.status(413).json({ success: false, message: 'Payload too large' });
        }
        const sanitized = sanitizeFixtureBody(req.body);
        if (!sanitized) {
          return res
            .status(400)
            .json({ success: false, message: 'Invalid or missing tournament fields' });
        }
        // Only overwrite existing doc IDs when caller presents valid admin secret
        if (id && !isAuthorizedAdmin(req)) {
          return res
            .status(403)
            .json({ success: false, message: 'Forbidden: overwriting existing fixtures requires authorization' });
        }
        const saved = await saveFixture(sanitized, id);
        return res.status(200).json(saved);
      }

      case 'DELETE':
        if (!isAuthorizedAdmin(req)) {
          return res
            .status(403)
            .json({ success: false, message: 'Forbidden: admin secret required to delete fixtures' });
        }
        if (!id) {
          return res.status(400).json({ success: false, message: 'Missing fixture id' });
        }
        const deleted = await deleteFixture(id);
        return res.status(200).json({ success: deleted });

      default:
        res.setHeader('Allow', ['GET', 'POST', 'DELETE']);
        return res.status(405).end(`Method ${method} Not Allowed`);
    }
  } catch (error: any) {
    console.error('API /api/fixtures error:', error);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
