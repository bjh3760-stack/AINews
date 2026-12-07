import { briefings as archivedBriefings, type Briefing } from "./briefings";

const githubSnapshotModules = import.meta.glob<Briefing>("./github-snapshots/*.json", {
  eager: true,
  import: "default",
});

const briefingsById = new Map(
  archivedBriefings.map((briefing) => [briefing.id, briefing] as const),
);

for (const snapshot of Object.values(githubSnapshotModules)) {
  if (snapshot?.id) briefingsById.set(snapshot.id, snapshot);
}

export const briefings: Briefing[] = [...briefingsById.values()].sort((left, right) =>
  right.id.localeCompare(left.id),
);
