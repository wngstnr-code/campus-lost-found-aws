"use client";

import Link from "next/link";
import { useState } from "react";
import { ApiError, createItem, uploadPhoto } from "@/lib/api";
import { saveToken } from "@/lib/token";
import { validate, type FormErrors, type FormValues } from "@/lib/validation";
import ItemFields from "@/components/ItemFields";
import PhotoPicker from "@/components/PhotoPicker";

const empty: FormValues = { type: "lost", title: "", description: "", location: "", contact: "" };

export default function NewItemPage() {
  const [values, setValues] = useState<FormValues>(empty);
  const [errors, setErrors] = useState<FormErrors>({});
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [created, setCreated] = useState<{ id: number; token: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setNotice("");
    const errs = validate(values);
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setBusy(true);
    try {
      let photoKey: string | undefined;
      if (photo) {
        try {
          photoKey = await uploadPhoto(photo);
        } catch (err) {
          if (err instanceof ApiError && err.status === 503) {
            setPhoto(null);
            setNotice("Upload foto tidak tersedia saat ini. Foto dihapus dari formulir, silakan kirim laporan tanpa foto.");
            return;
          }
          throw err;
        }
      }
      const res = await createItem({
        type: values.type,
        title: values.title.trim(),
        description: values.description,
        location: values.location.trim(),
        contact: values.contact.trim(),
        ...(photoKey ? { photoKey } : {}),
      });
      saveToken(res.item.id, res.editToken);
      setCreated({ id: res.item.id, token: res.editToken });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan.");
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created.token);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Tidak dapat menyalin otomatis. Salin token secara manual.");
    }
  };

  if (created) {
    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <h1 className="text-3xl font-bold tracking-tight">Laporan terkirim</h1>
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5">
          <h2 className="font-bold text-amber-950">Simpan edit token ini</h2>
          <p className="mt-1 text-sm text-amber-950">
            Token hanya ditampilkan sekali. Anda membutuhkannya untuk mengedit, menandai selesai, atau menghapus laporan.
            Token juga disimpan di browser ini.
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input
              readOnly
              aria-label="Edit token"
              value={created.token}
              onFocus={(e) => e.currentTarget.select()}
              className="input font-mono"
            />
            <button type="button" className="btn-primary shrink-0" onClick={copy}>
              {copied ? "Tersalin" : "Salin"}
            </button>
          </div>
          {error && (
            <p role="alert" className="mt-2 text-sm text-red-800">
              {error}
            </p>
          )}
        </div>
        <div className="flex gap-3">
          <Link href={`/item?id=${created.id}`} className="btn-primary">
            Lihat laporan
          </Link>
          <Link href="/" className="btn-secondary">
            Ke beranda
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-3xl font-bold tracking-tight">Laporkan barang</h1>
      <p className="mt-1 text-slate-700">Isi detail barang yang hilang atau yang Anda temukan.</p>

      <form onSubmit={submit} noValidate className="card mt-6 space-y-5 p-6">
        <ItemFields
          values={values}
          errors={errors}
          onChange={(p) => setValues((v) => ({ ...v, ...p }))}
          disabled={busy}
          showType
          idPrefix="new"
        />
        <PhotoPicker file={photo} onChange={setPhoto} disabled={busy} />

        {notice && (
          <div role="status" className="rounded-lg border border-sky-300 bg-sky-50 p-3 text-sm text-sky-900">
            {notice}
          </div>
        )}
        {error && (
          <div role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900">
            {error}
          </div>
        )}

        <div className="flex gap-3">
          <button type="submit" className="btn-primary" disabled={busy}>
            {busy ? "Mengirim..." : "Kirim laporan"}
          </button>
          <Link href="/" className="btn-secondary">
            Batal
          </Link>
        </div>
      </form>
    </div>
  );
}
