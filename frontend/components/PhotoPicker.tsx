"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { PHOTO_MAX_BYTES, PHOTO_TYPES } from "@/lib/api";

export default function PhotoPicker({
  file,
  onChange,
  existingUrl,
  disabled,
  id = "photo",
}: {
  file: File | null;
  onChange: (file: File | null) => void;
  existingUrl?: string | null;
  disabled?: boolean;
  id?: string;
}) {
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const pick = (f: File | undefined) => {
    if (!f) return;
    if (!PHOTO_TYPES.includes(f.type)) {
      setError("Format foto harus JPEG, PNG, atau WebP.");
    } else if (f.size > PHOTO_MAX_BYTES) {
      setError("Ukuran foto maksimal 5 MB.");
    } else {
      setError("");
      onChange(f);
    }
    if (inputRef.current) inputRef.current.value = "";
  };

  const shown = preview ?? existingUrl ?? null;

  return (
    <div>
      <label htmlFor={id} className="label">
        Foto (opsional)
      </label>
      <input
        ref={inputRef}
        id={id}
        type="file"
        accept={PHOTO_TYPES.join(",")}
        disabled={disabled}
        onChange={(e) => pick(e.target.files?.[0])}
        aria-describedby={`${id}-hint`}
        className="block w-full text-sm text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-200 file:px-4 file:py-2 file:text-sm file:font-semibold file:text-slate-800 hover:file:bg-slate-300"
      />
      <p id={`${id}-hint`} className="mt-1 text-xs text-slate-600">
        JPEG, PNG, atau WebP. Maksimal 5 MB.
      </p>
      {error && (
        <p role="alert" className="mt-1 text-sm text-red-700">
          {error}
        </p>
      )}
      {shown && (
        <div className="mt-3 flex items-start gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={shown} alt="Pratinjau foto" className="h-32 w-32 rounded-lg border border-slate-200 object-cover" />
          {file && (
            <button type="button" className="btn-secondary" onClick={() => onChange(null)} disabled={disabled}>
              Hapus pilihan
            </button>
          )}
        </div>
      )}
    </div>
  );
}
