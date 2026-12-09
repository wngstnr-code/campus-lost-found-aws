"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { ApiError, deleteItem, getItem, updateItem, uploadPhoto } from "@/lib/api";
import { fullDate, relativeTime } from "@/lib/format";
import { clearToken, getToken, saveToken } from "@/lib/token";
import { validate, type FormErrors, type FormValues } from "@/lib/validation";
import type { Item, ItemPatch } from "@/lib/types";
import { StatusBadge, TypeBadge } from "@/components/Badges";
import ConfirmDialog from "@/components/ConfirmDialog";
import ItemFields from "@/components/ItemFields";
import Photo from "@/components/Photo";
import PhotoPicker from "@/components/PhotoPicker";

function authMessage(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 401) return "Edit token diperlukan.";
    if (e.status === 403) return "Edit token salah.";
    if (e.status === 404) return "Laporan tidak ditemukan atau sudah dihapus.";
    return e.message;
  }
  return e instanceof Error ? e.message : "Terjadi kesalahan.";
}

function toValues(item: Item): FormValues {
  return {
    type: item.type,
    title: item.title,
    description: item.description,
    location: item.location,
    contact: item.contact,
  };
}

function ItemDetail() {
  const router = useRouter();
  const id = useSearchParams().get("id") ?? "";
  const validId = /^\d+$/.test(id);

  const [item, setItem] = useState<Item | null>(null);
  const [loadError, setLoadError] = useState("");
  const [token, setToken] = useState("");
  const [tokenInput, setTokenInput] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [values, setValues] = useState<FormValues | null>(null);
  const [errors, setErrors] = useState<FormErrors>({});
  const [photo, setPhoto] = useState<File | null>(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!validId) return;
    const ctrl = new AbortController();
    getItem(id, ctrl.signal)
      .then((it) => {
        setItem(it);
        setToken(getToken(it.id));
      })
      .catch((e) => {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setLoadError(e instanceof ApiError && e.status === 404 ? "Laporan tidak ditemukan." : authMessage(e));
      });
    return () => ctrl.abort();
  }, [id, validId]);

  const fail = useCallback(
    (e: unknown) => {
      setActionError(authMessage(e));
      if (item && e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        clearToken(item.id);
        setToken("");
        setEditing(false);
      }
      if (e instanceof ApiError && e.status === 404) setItem(null);
    },
    [item],
  );

  if (!validId) return <Missing message="Alamat laporan tidak valid." />;
  if (loadError) return <Missing message={loadError} />;
  if (!item) return <DetailSkeleton />;

  const saveManualToken = (e: React.FormEvent) => {
    e.preventDefault();
    const t = tokenInput.trim();
    if (!t) return;
    saveToken(item.id, t);
    setToken(t);
    setTokenInput("");
    setActionError("");
  };

  const markResolved = async () => {
    setBusy(true);
    setActionError("");
    try {
      setItem(await updateItem(item.id, { status: "resolved" }, token));
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const startEdit = () => {
    setValues(toValues(item));
    setErrors({});
    setPhoto(null);
    setNotice("");
    setActionError("");
    setEditing(true);
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!values) return;
    const errs = validate(values);
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setBusy(true);
    setActionError("");
    setNotice("");
    try {
      const patch: ItemPatch = {
        title: values.title.trim(),
        description: values.description,
        location: values.location.trim(),
        contact: values.contact.trim(),
      };
      if (photo) {
        try {
          patch.photoKey = await uploadPhoto(photo);
        } catch (err) {
          if (err instanceof ApiError && err.status === 503) {
            setPhoto(null);
            setNotice("Upload foto tidak tersedia saat ini. Foto dihapus dari formulir, silakan simpan perubahan tanpa foto baru.");
            return;
          }
          throw err;
        }
      }
      setItem(await updateItem(item.id, patch, token));
      setEditing(false);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    setActionError("");
    try {
      await deleteItem(item.id, token);
      clearToken(item.id);
      router.push("/");
    } catch (e) {
      setConfirmDelete(false);
      fail(e);
      setBusy(false);
    }
  };

  return (
    <article className="mx-auto max-w-3xl space-y-6">
      <Link href="/" className="inline-block rounded text-sm font-medium text-indigo-800 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700">
        Kembali ke daftar
      </Link>

      <div className="card overflow-hidden">
        {item.photoUrl && <Photo src={item.photoUrl} alt={item.title} className="max-h-96 w-full" />}
        <div className="space-y-4 p-6">
          <div className="flex flex-wrap items-center gap-2">
            <TypeBadge type={item.type} />
            <StatusBadge status={item.status} />
          </div>
          <h1 className="text-3xl font-bold tracking-tight">{item.title}</h1>
          {item.description && <p className="whitespace-pre-wrap text-slate-800">{item.description}</p>}
          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="font-semibold text-slate-600">Lokasi</dt>
              <dd className="mt-0.5 text-slate-900">{item.location}</dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-600">Kontak</dt>
              <dd className="mt-0.5 break-words text-slate-900">{item.contact}</dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-600">Dilaporkan</dt>
              <dd className="mt-0.5 text-slate-900">
                {fullDate(item.createdAt)} ({relativeTime(item.createdAt)})
              </dd>
            </div>
            {item.updatedAt !== item.createdAt && (
              <div>
                <dt className="font-semibold text-slate-600">Diperbarui</dt>
                <dd className="mt-0.5 text-slate-900">{fullDate(item.updatedAt)}</dd>
              </div>
            )}
          </dl>
        </div>
      </div>

      {actionError && (
        <div role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900">
          {actionError}
        </div>
      )}

      {token ? (
        editing && values ? (
          <form onSubmit={saveEdit} noValidate className="card space-y-5 p-6">
            <h2 className="text-xl font-bold">Edit laporan</h2>
            <ItemFields
              values={values}
              errors={errors}
              onChange={(p) => setValues((v) => (v ? { ...v, ...p } : v))}
              disabled={busy}
              idPrefix="edit"
            />
            <PhotoPicker file={photo} onChange={setPhoto} existingUrl={item.photoUrl} disabled={busy} id="edit-photo" />
            {notice && (
              <div role="status" className="rounded-lg border border-sky-300 bg-sky-50 p-3 text-sm text-sky-900">
                {notice}
              </div>
            )}
            <div className="flex gap-3">
              <button type="submit" className="btn-primary" disabled={busy}>
                {busy ? "Menyimpan..." : "Simpan perubahan"}
              </button>
              <button type="button" className="btn-secondary" onClick={() => setEditing(false)} disabled={busy}>
                Batal
              </button>
            </div>
          </form>
        ) : (
          <div className="card p-6">
            <h2 className="text-lg font-bold">Kelola laporan</h2>
            <div className="mt-3 flex flex-wrap gap-3">
              {item.status === "open" && (
                <button type="button" className="btn-success" onClick={markResolved} disabled={busy}>
                  Tandai selesai
                </button>
              )}
              <button type="button" className="btn-secondary" onClick={startEdit} disabled={busy}>
                Edit
              </button>
              <button type="button" className="btn-danger" onClick={() => setConfirmDelete(true)} disabled={busy}>
                Hapus
              </button>
            </div>
          </div>
        )
      ) : (
        <form onSubmit={saveManualToken} className="card p-6">
          <h2 className="text-lg font-bold">Punya edit token?</h2>
          <p className="mt-1 text-sm text-slate-700">Masukkan token untuk mengedit, menandai selesai, atau menghapus laporan ini.</p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <label htmlFor="token" className="sr-only">
              Edit token
            </label>
            <input
              id="token"
              className="input font-mono"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="Tempel edit token di sini"
              autoComplete="off"
            />
            <button type="submit" className="btn-primary shrink-0">
              Gunakan token
            </button>
          </div>
        </form>
      )}

      {confirmDelete && (
        <ConfirmDialog
          title="Hapus laporan ini?"
          message="Laporan dan fotonya akan dihapus permanen dan tidak dapat dikembalikan."
          confirmLabel="Ya, hapus"
          busy={busy}
          onConfirm={remove}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
    </article>
  );
}

function Missing({ message }: { message: string }) {
  return (
    <div className="py-16 text-center">
      <h1 className="text-2xl font-bold">{message}</h1>
      <Link href="/" className="btn-primary mt-6">
        Kembali ke beranda
      </Link>
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="mx-auto max-w-3xl animate-pulse" aria-busy="true" aria-label="Memuat laporan">
      <div className="card overflow-hidden">
        <div className="h-64 bg-slate-200" />
        <div className="space-y-3 p-6">
          <div className="h-5 w-32 rounded bg-slate-200" />
          <div className="h-8 w-2/3 rounded bg-slate-200" />
          <div className="h-4 w-full rounded bg-slate-200" />
        </div>
      </div>
    </div>
  );
}

export default function ItemPage() {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <ItemDetail />
    </Suspense>
  );
}
