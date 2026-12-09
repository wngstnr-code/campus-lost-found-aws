import Link from "next/link";
import type { Item } from "@/lib/types";
import { relativeTime } from "@/lib/format";
import { StatusBadge, TypeBadge } from "./Badges";
import Photo from "./Photo";

export default function ItemCard({ item }: { item: Item }) {
  return (
    <li>
      <Link
        href={`/item?id=${item.id}`}
        className="card group block h-full overflow-hidden transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700"
      >
        <Photo src={item.photoUrl} alt={item.title} className="h-40 w-full" />
        <div className="space-y-2 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <TypeBadge type={item.type} />
            <StatusBadge status={item.status} />
          </div>
          <h2 className="line-clamp-2 font-semibold text-slate-900 group-hover:text-indigo-800">
            {item.title}
          </h2>
          <p className="text-sm text-slate-700">Lokasi: {item.location}</p>
          <p className="text-xs text-slate-600">{relativeTime(item.createdAt)}</p>
        </div>
      </Link>
    </li>
  );
}

export function ItemCardSkeleton() {
  return (
    <li className="card animate-pulse overflow-hidden" aria-hidden="true">
      <div className="h-40 bg-slate-200" />
      <div className="space-y-3 p-4">
        <div className="h-5 w-24 rounded bg-slate-200" />
        <div className="h-5 w-3/4 rounded bg-slate-200" />
        <div className="h-4 w-1/2 rounded bg-slate-200" />
      </div>
    </li>
  );
}
