"use client";

import Link from "next/link";
import { ArrowLeft, LockKeyhole } from "lucide-react";

import { useI18n } from "@/components/i18n/locale-provider";
import { Button } from "@/components/ui/button";

/**
 * Shared terminal state for any deck entry point that cannot authorize the visitor.
 * One component keeps unknown decks, wrong PINs, and invalid tokens indistinguishable.
 */
export function DeckNotFound() {
  const { t } = useI18n();

  return (
    <main className="flex min-h-screen items-center justify-center px-6">
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100">
          <LockKeyhole className="h-5 w-5 text-slate-600" />
        </div>
        <h1 className="mt-5 text-2xl font-semibold tracking-tight text-slate-950">
          {t("deckShell.invalid.title")}
        </h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">
          {t("deckShell.invalid.body")}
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
