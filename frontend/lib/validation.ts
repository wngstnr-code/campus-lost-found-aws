export interface FormValues {
  type: "lost" | "found";
  title: string;
  description: string;
  location: string;
  contact: string;
}

export type FormErrors = Partial<Record<keyof FormValues, string>>;

export function validate(v: FormValues): FormErrors {
  const e: FormErrors = {};
  const title = v.title.trim();
  const location = v.location.trim();
  const contact = v.contact.trim();
  if (title.length < 3 || title.length > 120) {
    e.title = "Judul harus 3 sampai 120 karakter.";
  }
  if (v.description.length > 2000) {
    e.description = "Deskripsi maksimal 2000 karakter.";
  }
  if (location.length < 2 || location.length > 120) {
    e.location = "Lokasi harus 2 sampai 120 karakter.";
  }
  if (contact.length < 3 || contact.length > 120) {
    e.contact = "Kontak harus 3 sampai 120 karakter.";
  }
  return e;
}
