// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const { resolveMock } = vi.hoisted(() => ({ resolveMock: vi.fn() }));

vi.mock("@/server/auth", () => ({
  resolveViewPinAccess: resolveMock,
}));

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "10.0.0.5, 10.0.0.6" }),
}));

vi.mock("@/lib/i18n/server", () => ({
  getLocale: async () => "en",
}));

vi.mock("@/components/deck-loader", () => ({
  DeckLoader: (props: {
    deckId: string;
    requiredRole?: string;
    initialSession?: { token: string };
  }) => (
    <div
      data-testid="deck-loader"
      data-deck={props.deckId}
      data-role={props.requiredRole ?? ""}
      data-token={props.initialSession?.token ?? ""}
    />
  ),
}));

vi.mock("@/components/deck-not-found", () => ({
  DeckNotFound: () => <div data-testid="deck-not-found" />,
}));

vi.mock("@/components/deck-rate-limited", () => ({
  DeckRateLimited: ({ retryAfterSeconds }: { retryAfterSeconds: number }) => (
    <div data-testid="deck-rate-limited" data-retry={String(retryAfterSeconds)} />
  ),
}));

import ViewRoPinPage from "@/app/view-ro/[deckId]/[readOnlyPin]/page";

async function renderPage(): Promise<void> {
  const element = await ViewRoPinPage({
    params: Promise.resolve({ deckId: "deck-1", readOnlyPin: "123456" }),
  });
  render(element);
}

beforeEach(() => {
  resolveMock.mockReset();
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("read-only PIN page", () => {
  it("renders the viewer with the server-resolved session", async () => {
    resolveMock.mockResolvedValue({
      status: "ready",
      deckId: "deck-1",
      title: "Deck",
      role: "viewer",
      protected: true,
      unlockToken: "v1.server",
      expiresAt: Date.now() + 60_000,
    });

    await renderPage();

    const loader = await screen.findByTestId("deck-loader");
    expect(loader).toHaveAttribute("data-deck", "deck-1");
    expect(loader).toHaveAttribute("data-role", "viewer");
    expect(loader).toHaveAttribute("data-token", "v1.server");
    expect(resolveMock).toHaveBeenCalledWith("deck-1", "123456", "10.0.0.5");
  });

  it("renders the generic not-found state without a session", async () => {
    resolveMock.mockResolvedValue({ status: "not-found" });

    await renderPage();

    expect(await screen.findByTestId("deck-not-found")).toBeInTheDocument();
    expect(screen.queryByTestId("deck-loader")).not.toBeInTheDocument();
  });

  it("renders the rate-limited state with the retry window in seconds", async () => {
    resolveMock.mockResolvedValue({ status: "rate-limited", retryAfterMs: 15_000 });

    await renderPage();

    const state = await screen.findByTestId("deck-rate-limited");
    expect(state).toHaveAttribute("data-retry", "15");
  });

  it("renders the unavailable state when the session secret is missing", async () => {
    resolveMock.mockResolvedValue({ status: "not-configured" });

    await renderPage();

    expect(await screen.findByText("We couldn't open the deck")).toBeInTheDocument();
    expect(screen.queryByTestId("deck-loader")).not.toBeInTheDocument();
  });
});
