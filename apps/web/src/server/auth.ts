import { eq } from "drizzle-orm";

import { decks, getDatabase } from "@mini-deck/db";
import {
  UNLOCK_SESSION_DURATION_MS,
  createUnlockSessionToken,
  hashToken,
  resolveRole,
  resolveUnlockSessionSecret,
  verifyUnlockSessionToken,
  type Role,
} from "@mini-deck/deck";

import { getServerEnv } from "./env";
import { getViewPinDeckLimiter, getViewPinIpLimiter } from "./rate-limit";
import { isSixDigitPin, verifyPin } from "./pins";

export interface AuthorizedDeck {
  deckId: string;
  title: string;
  role: Role;
  protected: boolean;
}

export interface DeckLinkAccess extends AuthorizedDeck {
  requiresPin: boolean;
}

export interface DeckRow {
  id: string;
  title: string;
  editTokenHash: string;
  viewTokenHash: string;
  joinCode: string | null;
  editPinHash: string | null;
  viewPinHash: string | null;
  pinVersion: number;
}

async function loadDeck(deckId: string): Promise<DeckRow | null> {
  const { db } = getDatabase();
  const rows = await db.select().from(decks).where(eq(decks.id, deckId)).limit(1);
  return rows[0] ?? null;
}

export function isProtectedDeck(deck: Pick<DeckRow, "editPinHash" | "viewPinHash">): boolean {
  return Boolean(deck.editPinHash && deck.viewPinHash);
}

export function getDeckSessionSecret(): string {
  const env = getServerEnv();
  return resolveUnlockSessionSecret(env.DECK_SESSION_SECRET, env.NODE_ENV);
}

async function resolveSessionToken(
  deck: DeckRow,
  token: string,
): Promise<Role | null> {
  if (!token.startsWith("v1.")) return null;
  let secret: string;
  try {
    secret = getDeckSessionSecret();
  } catch {
    return null;
  }
  const payload = await verifyUnlockSessionToken(token, secret);
  if (
    !payload ||
    payload.deckId !== deck.id ||
    payload.pinVersion !== deck.pinVersion
  ) {
    return null;
  }
  return payload.role;
}

export async function resolveDeckLink(
  deckId: string,
  token: string | null,
): Promise<DeckLinkAccess | null> {
  if (!token) return null;
  const deck = await loadDeck(deckId);
  if (!deck) return null;

  const sessionRole = await resolveSessionToken(deck, token);
  if (sessionRole) {
    return {
      deckId,
      title: deck.title,
      role: sessionRole,
      protected: isProtectedDeck(deck),
      requiresPin: false,
    };
  }

  const tokenHash = await hashToken(token);
  const role = resolveRole(tokenHash, deck.editTokenHash, deck.viewTokenHash);
  if (!role) return null;
  const protectedDeck = isProtectedDeck(deck);
  return {
    deckId,
    title: deck.title,
    role,
    protected: protectedDeck,
    requiresPin: protectedDeck,
  };
}

export async function authorizeDeck(
  deckId: string,
  token: string | null,
): Promise<AuthorizedDeck | null> {
  const access = await resolveDeckLink(deckId, token);
  if (!access || access.requiresPin) return null;
  return {
    deckId: access.deckId,
    title: access.title,
    role: access.role,
    protected: access.protected,
  };
}

export async function verifyDeckPin(
  deckId: string,
  role: Role,
  pin: string,
): Promise<boolean> {
  const deck = await loadDeck(deckId);
  if (!deck || !isProtectedDeck(deck)) return false;
  return verifyPin(pin, role === "editor" ? deck.editPinHash : deck.viewPinHash);
}

export async function issueDeckSession(
  deckId: string,
  role: Role,
): Promise<{ unlockToken: string; expiresAt: number }> {
  const deck = await loadDeck(deckId);
  if (!deck) {
    throw new Error("Deck not found");
  }
  return issueSessionForDeck(deck, role);
}

async function issueSessionForDeck(
  deck: DeckRow,
  role: Role,
): Promise<{ unlockToken: string; expiresAt: number }> {
  const expiresAt = Date.now() + UNLOCK_SESSION_DURATION_MS;
  const unlockToken = await createUnlockSessionToken(
    {
      deckId: deck.id,
      role,
      pinVersion: deck.pinVersion,
      exp: expiresAt,
    },
    getDeckSessionSecret(),
  );
  return { unlockToken, expiresAt };
}

export type ViewPinAccess =
  | {
      status: "ready";
      deckId: string;
      title: string;
      role: "viewer";
      protected: boolean;
      unlockToken: string;
      expiresAt: number;
    }
  | { status: "not-found" }
  | { status: "rate-limited"; retryAfterMs: number }
  | { status: "not-configured" };

/**
 * Authenticates a read-only URL that carries only a deck id and the six-digit view PIN.
 * The view PIN is the only secret on that route, so it never resolves to the editor role.
 *
 * Tokens are reserved synchronously before the PIN comparison so a burst of parallel
 * guesses cannot all slip past the limit while the hash is computed, and the reservation
 * is refunded when the visit turns out to be legitimate. Open decks skip the buckets
 * entirely, and an unknown deck id only charges the per-address bucket.
 */
export async function resolveViewPinAccess(
  deckId: string,
  pin: string,
  clientIp: string,
): Promise<ViewPinAccess> {
  const deck = await loadDeck(deckId);
  if (!deck) {
    const ipBudget = getViewPinIpLimiter().take(clientIp);
    return ipBudget.allowed
      ? { status: "not-found" }
      : { status: "rate-limited", retryAfterMs: ipBudget.retryAfterMs };
  }
  return resolveLoadedDeckViewPin(deck, pin, clientIp);
}

/**
 * The authorization step of a read-only PIN URL once the deck row is loaded.
 * Kept separate so the reserve-before-verify ordering can be tested without a
 * concurrent database round trip.
 */
export async function resolveLoadedDeckViewPin(
  deck: DeckRow,
  pin: string,
  clientIp: string,
): Promise<ViewPinAccess> {
  const protectedDeck = isProtectedDeck(deck);
  if (protectedDeck) {
    const ipBudget = getViewPinIpLimiter().take(clientIp);
    if (!ipBudget.allowed) {
      return { status: "rate-limited", retryAfterMs: ipBudget.retryAfterMs };
    }

    const deckBudget = getViewPinDeckLimiter().take(deck.id);
    if (!deckBudget.allowed) {
      getViewPinIpLimiter().refund(clientIp);
      return { status: "rate-limited", retryAfterMs: deckBudget.retryAfterMs };
    }

    const valid = isSixDigitPin(pin) && (await verifyPin(pin, deck.viewPinHash));
    if (!valid) {
      return { status: "not-found" };
    }

    getViewPinIpLimiter().refund(clientIp);
    getViewPinDeckLimiter().refund(deck.id);
  }

  try {
    const session = await issueSessionForDeck(deck, "viewer");
    return {
      status: "ready",
      deckId: deck.id,
      title: deck.title,
      role: "viewer",
      protected: protectedDeck,
      ...session,
    };
  } catch {
    return { status: "not-configured" };
  }
}

export async function findDeckByJoinCode(code: string): Promise<DeckRow | null> {
  const { db } = getDatabase();
  const rows = await db
    .select()
    .from(decks)
    .where(eq(decks.joinCode, code))
    .limit(1);
  return rows[0] ?? null;
}
