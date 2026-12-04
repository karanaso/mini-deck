import { DeckLoader } from "@/components/deck-loader";

export default async function ReadOnlyViewPage({
  params,
}: {
  params: Promise<{ deckId: string; viewToken: string }>;
}) {
  const { deckId, viewToken } = await params;
  return (
    <DeckLoader deckId={deckId} linkToken={viewToken} requiredRole="viewer" />
  );
}
