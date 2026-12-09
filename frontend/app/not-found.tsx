import Link from "next/link";

export default function NotFound() {
  return (
    <div className="py-16 text-center">
      <p className="text-5xl font-bold text-indigo-800">404</p>
      <h1 className="mt-4 text-2xl font-bold">Halaman tidak ditemukan</h1>
      <p className="mt-2 text-slate-700">Alamat yang Anda tuju tidak ada atau sudah dipindahkan.</p>
      <Link href="/" className="btn-primary mt-6">
        Kembali ke beranda
      </Link>
    </div>
  );
}
