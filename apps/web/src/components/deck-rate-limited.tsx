"use client";

import Link from "next/link";
import { ArrowLeft, Clock3 } from "lucide-react";

import { useI18n } from "@/components/i18n/locale-provider";
import { Button } from "@/components/ui/button";

/**
 * Terminal state for a read-only PIN URL whose attempt budget is exhausted.
 * The PIN is the only secret on that route, so the client is told to wait instead of
 * being allowed to keep guessing.
 */
export function DeckRateLimited({ retryAfterSeconds }: { retryAfterSeconds: number }) {
  const { t } = useI18n();
  const seconds = Math.max(1, Math.ceil(retryAfterSeconds));

  return (
    <main className="flex min-h-screen items-center justify-center px-6">
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50">
          <Clock3 className="h-5 w-5 text-amber-600" />
        </div>
        <h1 className="mt-5 text-2xl font-semibold tracking-tight text-slate-950">
          {t("deckShell.rateLimited.title")}
        </h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">
          {t("deckShell.rateLimited.body")}
        </p>
        <p className="mt-3 text-sm font-medium text-slate-700" data-testid="retry-after">
          {seconds}s
        </p>
        <Button asChild className="mt-6">
          <Link href="/">
            <ArrowLeft className="h-4 w-4" />
            {t("common.backToMiniDeck")}
          </Link>
        </Button>
      </div>
    </main>
  );
}
