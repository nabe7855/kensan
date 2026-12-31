const plain = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s・･\-‐ー－()（）]/g, "");

/** Exercises whose name fits what the user said; exact first, then partial. */
export function matchExercises<T extends { name_ja: string; name_en: string | null }>(
  list: T[],
  query: string,
): T[] {
  const q = plain(query);
  if (!q) return [];
  const names = (e: T) => [e.name_ja, e.name_en ?? ""].map(plain).filter(Boolean);
  const exact = list.filter((e) => names(e).includes(q));
  if (exact.length) return exact;
  return list.filter((e) =>
    names(e).some((n) => n.includes(q) || (n.length >= 3 && q.includes(n))),
  );
}
