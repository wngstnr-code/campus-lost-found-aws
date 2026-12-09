import type { ItemStatus, ItemType } from "@/lib/types";

export function TypeBadge({ type }: { type: ItemType }) {
  const cls =
    type === "lost"
      ? "bg-rose-100 text-rose-800"
      : "bg-sky-100 text-sky-800";
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold tracking-wide ${cls}`}>
      {type === "lost" ? "HILANG" : "DITEMUKAN"}
    </span>
  );
}

export function StatusBadge({ status }: { status: ItemStatus }) {
  const cls =
    status === "open"
      ? "bg-amber-100 text-amber-900"
      : "bg-emerald-100 text-emerald-900";
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${cls}`}>
      {status === "open" ? "Open" : "Selesai"}
    </span>
  );
}
