"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { listItems } from "@/lib/api";
import type { Item } from "@/lib/types";
import ItemCard, { ItemCardSkeleton } from "@/components/ItemCard";

const typeOptions = [
  ["", "Semua"],
  ["lost", "Hilang"],
  ["found", "Ditemukan"],
] as const;

const statusOptions = [
  ["", "Semua"],
  ["open", "Open"],
  ["resolved", "Selesai"],
] as const;

function Segmented({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly (readonly [string, string])[];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex items-center gap-2">
      <span className="text-sm font-medium text-slate-800">{label}</span>
      <div className="inline-flex overflow-hidden rounded-lg border border-slate-300 bg-white">
        {options.map(([val, text]) => (
          <button
            key={val}
            type="button"
            aria-pressed={value === val}
            onClick={() => onChange(val)}
            className={`px-3 py-1.5 text-sm font-medium focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-700 ${
              value === val ? "bg-indigo-700 text-white" : "text-slate-800 hover:bg-slate-100"
            }`}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function HomePage() {
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [items, setItems] = useState<Item[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 350);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    const ctrl = new AbortController();
    listItems({ type, status, q, limit: 100 }, ctrl.signal)
      .then((res) => {
        setItems(res.items);
        setTotal(res.total);
        setError("");
      })
      .catch((e) => {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setItems([]);
        setError(e instanceof Error ? e.message : "Terjadi kesalahan.");
      });
    return () => ctrl.abort();
  }, [type, status, q, reloadKey]);

  const loading = items === null;
  const filtered = type !== "" || status !== "" || q !== "";

  const changeFilter = (setter: (v: string) => void) => (v: string) => {
    setItems(null);
    setter(v);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Barang hilang dan ditemukan</h1>
          <p className="mt-1 text-slate-700">Cari barangmu atau bantu orang lain menemukannya kembali.</p>
        </div>
        <Link href="/new" className="btn-primary">
          Laporkan barang
        </Link>
      </div>

      <div className="card space-y-4 p-4">
        <div>
          <label htmlFor="search" className="label">
            Cari barang
          </label>
          <input
            id="search"
            type="search"
            className="input"
            placeholder="Judul, deskripsi, atau lokasi"
            value={search}
            onChange={(e) => {
              setItems(null);
              setSearch(e.target.value);
            }}
          />
        </div>
        <div className="flex flex-wrap gap-x-8 gap-y-3">
          <Segmented label="Jenis" options={typeOptions} value={type} onChange={changeFilter(setType)} />
          <Segmented label="Status" options={statusOptions} value={status} onChange={changeFilter(setStatus)} />
        </div>
      </div>

      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-900">
          <span>{error}</span>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              setItems(null);
              setReloadKey((k) => k + 1);
            }}
          >
            Coba lagi
          </button>
        </div>
      )}

      {loading ? (
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true" aria-label="Memuat daftar">
          {Array.from({ length: 6 }, (_, i) => (
            <ItemCardSkeleton key={i} />
          ))}
        </ul>
      ) : items.length === 0 ? (
        !error && (
          <div className="card px-6 py-14 text-center">
            <p className="text-lg font-semibold">
              {filtered ? "Tidak ada barang yang cocok" : "Belum ada laporan"}
            </p>
            <p className="mt-1 text-slate-700">
              {filtered ? "Coba ubah filter atau kata kunci pencarian." : "Jadilah yang pertama melaporkan barang."}
            </p>
            {!filtered && (
              <Link href="/new" className="btn-primary mt-5">
                Laporkan barang
              </Link>
            )}
          </div>
        )
      ) : (
        <>
          <p className="text-sm text-slate-600" aria-live="polite">
            Menampilkan {items.length} dari {total} laporan
          </p>
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => (
              <ItemCard key={item.id} item={item} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
