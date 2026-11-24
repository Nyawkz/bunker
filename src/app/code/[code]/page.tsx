import GameClient from "@/features/game/game-client";

export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <GameClient mode="join" code={code} />;
}
