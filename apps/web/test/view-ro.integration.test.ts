import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";

import { decks, getDatabase } from "@mini-deck/db";

import {
  resolveDeckLink,
  resolveLoadedDeckViewPin,
  resolveViewPinAccess,
} from "@/server/auth";
import { resetServerEnvForTests } from "@/server/env";
import { resetRateLimitersForTests } from "@/server/rate-limit";
import { resetAssetStorageForTests } from "@/server/storage";
import { resetIntegrationState } from "../../../test/integration-helpers";
import { createOpenDeck, createProtectedDeck } from "./access-helpers";

const originalEnv = { ...process.env };

beforeEach(async () => {
  await resetIntegrationState();
  resetRateLimitersForTests();
  resetAssetStorageForTests();
  process.env.VIEW_PIN_IP_RATE_LIMIT = "100";
  process.env.VIEW_PIN_DECK_RATE_LIMIT = "100";
  resetServerEnvForTests();
});

afterEach(() => {
  process.env = { ...originalEnv };
  resetServerEnvForTests();
  resetRateLimitersForTests();
});

describe("resolveViewPinAccess", () => {
  it("opens an open deck with a viewer session and ignores the PIN value", async () => {
    const deck = await createOpenDeck();

    const result = await resolveViewPinAccess(deck.deckId, "000000", "10.0.0.1");

    expect(result).toMatchObject({
      status: "ready",
      deckId: deck.deckId,
      title: deck.title,
      role: "viewer",
      protected: false,
    });
    if (result.status !== "ready") throw new Error("expected ready");
    expect(result.unlockToken.startsWith("v1.")).toBe(true);
    expect(result.expiresAt).toBeGreaterThan(Date.now());

    const link = await resolveDeckLink(deck.deckId, result.unlockToken);
    expect(link?.role).toBe("viewer");
    expect(link?.requiresPin).toBe(false);
  });

  it("opens a protected deck with the view PIN in a single call", async () => {
    const deck = await createProtectedDeck();

    const result = await resolveViewPinAccess(deck.deckId, deck.viewPin, "10.0.0.2");

    expect(result).toMatchObject({
      status: "ready",
      role: "viewer",
      protected: true,
    });
    if (result.status !== "ready") throw new Error("expected ready");
    const link = await resolveDeckLink(deck.deckId, result.unlockToken);
    expect(link?.role).toBe("viewer");
    expect(link?.requiresPin).toBe(false);
  });

  it("rejects the edit PIN", async () => {
    const deck = await createProtectedDeck();

    const result = await resolveViewPinAccess(deck.deckId, deck.editPin, "10.0.0.3");

    expect(result).toEqual({ status: "not-found" });
  });

  it("rejects a wrong six-digit PIN", async () => {
    const deck = await createProtectedDeck();
    const wrong = deck.viewPin === "000000" ? "111111" : "000000";

    const result = await resolveViewPinAccess(deck.deckId, wrong, "10.0.0.4");

    expect(result).toEqual({ status: "not-found" });
  });

  it("rejects a malformed PIN before the hash comparison", async () => {
    const deck = await createProtectedDeck();

    expect(await resolveViewPinAccess(deck.deckId, "12345", "10.0.0.5")).toEqual({
      status: "not-found",
    });
    expect(await resolveViewPinAccess(deck.deckId, "abcdef", "10.0.0.6")).toEqual({
      status: "not-found",
    });
  });

  it("rejects an unknown deck id", async () => {
    const result = await resolveViewPinAccess("does-not-exist", "123456", "10.0.0.7");

    expect(result).toEqual({ status: "not-found" });
  });

  it("rate-limits repeated attempts from one client address", async () => {
    process.env.VIEW_PIN_IP_RATE_LIMIT = "2";
    resetServerEnvForTests();
    resetRateLimitersForTests();
    const deck = await createProtectedDeck();

    expect((await resolveViewPinAccess(deck.deckId, "000000", "10.0.0.8")).status).not.toBe(
      "rate-limited",
    );
    expect((await resolveViewPinAccess(deck.deckId, "000000", "10.0.0.8")).status).not.toBe(
      "rate-limited",
    );

    const third = await resolveViewPinAccess(deck.deckId, deck.viewPin, "10.0.0.8");
    expect(third.status).toBe("rate-limited");
    if (third.status !== "rate-limited") throw new Error("expected rate-limited");
    expect(third.retryAfterMs).toBeGreaterThan(0);
  });

  it("rate-limits a deck across client addresses", async () => {
    process.env.VIEW_PIN_DECK_RATE_LIMIT = "2";
    resetServerEnvForTests();
    resetRateLimitersForTests();
    const deck = await createProtectedDeck();

    expect((await resolveViewPinAccess(deck.deckId, "000000", "10.0.1.1")).status).not.toBe(
      "rate-limited",
    );
    expect((await resolveViewPinAccess(deck.deckId, "000000", "10.0.1.2")).status).not.toBe(
      "rate-limited",
    );

    const third = await resolveViewPinAccess(deck.deckId, deck.viewPin, "10.0.1.3");
    expect(third.status).toBe("rate-limited");
    if (third.status !== "rate-limited") throw new Error("expected rate-limited");
    expect(third.retryAfterMs).toBeGreaterThan(0);
  });

  it("bounds a burst of parallel wrong PIN attempts", async () => {
    process.env.VIEW_PIN_IP_RATE_LIMIT = "2";
    process.env.VIEW_PIN_DECK_RATE_LIMIT = "100";
    resetServerEnvForTests();
    resetRateLimitersForTests();
    const deck = await createProtectedDeck();
    const wrongPin = deck.viewPin === "000000" ? "111111" : "000000";
    const rows = await getDatabase()
      .db.select()
      .from(decks)
      .where(eq(decks.id, deck.deckId))
      .limit(1);
    const row = rows[0];

    const results = await Promise.all(
      Array.from({ length: 20 }, () =>
        resolveLoadedDeckViewPin(row, wrongPin, "10.0.9.1"),
      ),
    );

    const evaluated = results.filter((result) => result.status !== "rate-limited");
    expect(evaluated.length).toBeLessThanOrEqual(2);
    expect(evaluated.every((result) => result.status === "not-found")).toBe(true);
    expect(results.some((result) => result.status === "rate-limited")).toBe(true);
  });

  it("refunds the address reservation when the deck budget rejects the attempt", async () => {
    process.env.VIEW_PIN_IP_RATE_LIMIT = "1";
    process.env.VIEW_PIN_DECK_RATE_LIMIT = "1";
    resetServerEnvForTests();
    resetRateLimitersForTests();
    const deck = await createProtectedDeck();
    const otherDeck = await createProtectedDeck();
    const wrongPin = deck.viewPin === "000000" ? "111111" : "000000";

    await resolveViewPinAccess(deck.deckId, wrongPin, "10.0.4.1");
    const rejected = await resolveViewPinAccess(deck.deckId, deck.viewPin, "10.0.4.2");
    expect(rejected.status).toBe("rate-limited");

    const afterRefund = await resolveViewPinAccess(otherDeck.deckId, wrongPin, "10.0.4.2");
    expect(afterRefund.status).toBe("not-found");
  });

  it("leaves the budget unspent when the session secret is missing", async () => {
    const deck = await createProtectedDeck();
    process.env.VIEW_PIN_IP_RATE_LIMIT = "1";
    process.env.VIEW_PIN_DECK_RATE_LIMIT = "1";
    process.env.NODE_ENV = "production";
    process.env.DECK_SESSION_SECRET = "";
    resetServerEnvForTests();
    resetRateLimitersForTests();

    expect((await resolveViewPinAccess(deck.deckId, deck.viewPin, "10.0.5.1")).status).toBe(
      "not-configured",
    );
    expect((await resolveViewPinAccess(deck.deckId, deck.viewPin, "10.0.5.1")).status).toBe(
      "not-configured",
    );
  });

  it("does not consume the budget for successful opens", async () => {
    process.env.VIEW_PIN_IP_RATE_LIMIT = "1";
    process.env.VIEW_PIN_DECK_RATE_LIMIT = "1";
    resetServerEnvForTests();
    resetRateLimitersForTests();
    const deck = await createProtectedDeck();

    for (let visit = 0; visit < 3; visit += 1) {
      const result = await resolveViewPinAccess(deck.deckId, deck.viewPin, "10.0.2.1");
      expect(result.status).toBe("ready");
    }
  });

  it("does not throttle an open deck", async () => {
    process.env.VIEW_PIN_DECK_RATE_LIMIT = "1";
    resetServerEnvForTests();
    resetRateLimitersForTests();
    const deck = await createOpenDeck();

    for (const ip of ["10.0.3.1", "10.0.3.2", "10.0.3.3"]) {
      const result = await resolveViewPinAccess(deck.deckId, "000000", ip);
      expect(result.status).toBe("ready");
    }
  });

  it("reports a missing session secret as not configured in production", async () => {
    const deck = await createProtectedDeck();
    process.env.NODE_ENV = "production";
    process.env.DECK_SESSION_SECRET = "";
    resetServerEnvForTests();

    const result = await resolveViewPinAccess(deck.deckId, deck.viewPin, "10.0.0.9");

    expect(result).toEqual({ status: "not-configured" });
  });
});
