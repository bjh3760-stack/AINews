import { briefings as archivedBriefings } from "./briefings";
import type { PublicBriefing } from "@/lib/briefing-types";

export type Briefing = PublicBriefing;

const githubSnapshotModules = import.meta.glob<PublicBriefing>("./github-snapshots/*.json", {
  eager: true,
  import: "default",
});

const briefingsById = new Map<string, PublicBriefing>(
  (archivedBriefings as unknown as PublicBriefing[]).map((briefing) => [briefing.id, briefing] as const),
);

for (const snapshot of Object.values(githubSnapshotModules)) {
  if (snapshot?.id) briefingsById.set(snapshot.id, snapshot);
}

export const briefings: PublicBriefing[] = [...briefingsById.values()].sort((left, right) =>
  right.id.localeCompare(left.id),
);
