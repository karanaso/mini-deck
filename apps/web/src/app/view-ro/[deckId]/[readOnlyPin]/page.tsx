import Link from "next/link";
import { headers } from "next/headers";
import { ArrowLeft } from "lucide-react";

import { DeckLoader } from "@/components/deck-loader";
import { DeckNotFound } from "@/components/deck-not-found";
import { DeckRateLimited } from "@/components/deck-rate-limited";
import { Button } from "@/components/ui/button";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { getLocale } from "@/lib/i18n/server";
import { getClientIpFromHeaders } from "@/server/api";
import { resolveViewPinAccess } from "@/server/auth";

export const dynamic = "force-dynamic";

function DeckUnavailable({
  title,
  body,
  backLabel,
}: {
  title: string;
  body: string;
  backLabel: string;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center px-6">
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-950">{title}</h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">{body}</p>
        <Button asChild className="mt-6">
          <Link href="/">
            <ArrowLeft className="h-4 w-4" />
            {backLabel}
          </Link>
        </Button>
      </div>
    </main>
  );
}

/**
 * Public read-only entry point for integrations that store a deck id and the six-digit
 * view PIN separately. The PIN is the only credential on this route, so it is verified
 * here, in the same request, and never resolves to anything but the viewer role.
 */
export default async function ViewRoPinPage({
  params,
}: {
  params: Promise<{ deckId: string; readOnlyPin: string }>;
}) {
  const { deckId, readOnlyPin } = await params;
  const headerStore = await headers();
  const access = await resolveViewPinAccess(
    deckId,
    readOnlyPin,
    getClientIpFromHeaders(headerStore),
  );

  if (access.status === "ready") {
    return (
      <DeckLoader
        deckId={deckId}
        requiredRole="viewer"
        initialSession={{
          title: access.title,
          role: access.role,
          protected: access.protected,
          token: access.unlockToken,
        }}
      />
    );
  }

  if (access.status === "rate-limited") {
    return <DeckRateLimited retryAfterSeconds={access.retryAfterMs / 1000} />;
  }

  if (access.status === "not-configured") {
    const t = getDictionary(await getLocale());
    return (
      <DeckUnavailable
        title={t["deckShell.error.title"]}
        body={t["deckShell.error.body"]}
        backLabel={t["common.backToMiniDeck"]}
      />
    );
  }

  return <DeckNotFound />;
}
