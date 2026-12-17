export const stations = ["lofi", "jazz"] as const;
export type Station = (typeof stations)[number];

export type Piece = {
  id: string;
  station: Station;
  seconds: number;
};

export const catalog: readonly Piece[] = [
  { id: "lofi-preview", station: "lofi", seconds: 146 },
  { id: "jazz-preview", station: "jazz", seconds: 150 },
  { id: "noon-lane", station: "lofi", seconds: 142 },
];

export function readStations(raw: unknown): Station[] {
  const values: unknown[] = Array.isArray(raw) ? raw : [];
  const selected = stations.filter(
    (id) => values.includes(id) || values.includes(id === "lofi" ? "pocket" : "cafe"),
  );
  return selected.length ? selected : [...stations];
}

// Only a source that became current counts as played: discarding a preload
// must not discard a song from the next shuffle cycle.
export function choosePiece(
  selected: readonly Station[],
  played: Set<string>,
  current?: Piece,
  pieces = catalog,
): Piece {
  const eligible = pieces.filter((song) => selected.includes(song.station));
  if (!eligible.length) throw new RangeError("No matching music");
  // A queued repeat of the only song must not reset history when the
  // listener adds another station before that repeat becomes current.
  if (eligible.length === 1) return eligible[0]!;
  let pool = eligible.filter((song) => !played.has(song.id) && song.id !== current?.id);
  if (!pool.length) {
    played.clear();
    pool = eligible.filter((song) => song.id !== current?.id);
  }
  return pool[Math.floor(Math.random() * pool.length)]!;
}
