import type { FormErrors, FormValues } from "@/lib/validation";

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="mt-1 text-sm text-red-700">
      {message}
    </p>
  );
}

export default function ItemFields({
  values,
  errors,
  onChange,
  disabled,
  showType,
  idPrefix = "f",
}: {
  values: FormValues;
  errors: FormErrors;
  onChange: (patch: Partial<FormValues>) => void;
  disabled?: boolean;
  showType?: boolean;
  idPrefix?: string;
}) {
  const p = idPrefix;
  const ariaFor = (k: keyof FormValues) =>
    errors[k] ? { "aria-invalid": true, "aria-describedby": `${p}-${k}-err` } : {};

  return (
    <>
      {showType && (
        <fieldset disabled={disabled}>
          <legend className="label">Jenis laporan</legend>
          <div className="flex gap-3">
            {(
              [
                ["lost", "Barang hilang"],
                ["found", "Barang ditemukan"],
              ] as const
            ).map(([val, text]) => (
              <label
                key={val}
                className="flex flex-1 cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm has-checked:border-indigo-700 has-checked:bg-indigo-50 has-focus-visible:outline-2 has-focus-visible:outline-indigo-700"
              >
                <input
                  type="radio"
                  name={`${p}-type`}
                  value={val}
                  checked={values.type === val}
                  onChange={() => onChange({ type: val })}
                  className="accent-indigo-700"
                />
                {text}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <div>
        <label htmlFor={`${p}-title`} className="label">
          Judul
        </label>
        <input
          id={`${p}-title`}
          className="input"
          value={values.title}
          maxLength={120}
          disabled={disabled}
          onChange={(e) => onChange({ title: e.target.value })}
          placeholder="Contoh: Dompet coklat"
          {...ariaFor("title")}
        />
        <FieldError id={`${p}-title-err`} message={errors.title} />
      </div>

      <div>
        <label htmlFor={`${p}-description`} className="label">
          Deskripsi (opsional)
        </label>
        <textarea
          id={`${p}-description`}
          className="input min-h-28"
          value={values.description}
          maxLength={2000}
          disabled={disabled}
          onChange={(e) => onChange({ description: e.target.value })}
          placeholder="Ciri-ciri barang, kapan terakhir terlihat, dan sebagainya"
          {...ariaFor("description")}
        />
        <FieldError id={`${p}-description-err`} message={errors.description} />
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor={`${p}-location`} className="label">
            Lokasi
          </label>
          <input
            id={`${p}-location`}
            className="input"
            value={values.location}
            maxLength={120}
            disabled={disabled}
            onChange={(e) => onChange({ location: e.target.value })}
            placeholder="Contoh: Kantin Teknik"
            {...ariaFor("location")}
          />
          <FieldError id={`${p}-location-err`} message={errors.location} />
        </div>
        <div>
          <label htmlFor={`${p}-contact`} className="label">
            Kontak
          </label>
          <input
            id={`${p}-contact`}
            className="input"
            value={values.contact}
            maxLength={120}
            disabled={disabled}
            onChange={(e) => onChange({ contact: e.target.value })}
            placeholder="Email, WhatsApp, atau Instagram"
            {...ariaFor("contact")}
          />
          <FieldError id={`${p}-contact-err`} message={errors.contact} />
        </div>
      </div>
    </>
  );
}
