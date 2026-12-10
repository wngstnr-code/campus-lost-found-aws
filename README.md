# Campus Lost & Found di AWS

Aplikasi web untuk melaporkan barang hilang dan barang temuan di kampus. Pengguna bisa membuat laporan beserta foto, mencari laporan, lalu menandai laporan selesai saat barang sudah kembali. Aplikasi di-deploy di AWS Academy Learner Lab memakai arsitektur tiga lapis yang tahan terhadap kegagalan instance.

**Video demo:** [Demo Video_545092_WangsitNursyahada_CC.mp4](https://drive.google.com/file/d/1llfGsp66Szgf0OmKV1kxl-A47j1AG3nn/view?usp=sharing)

## Arsitektur (as-built)

![Arsitektur as-built](arsitektur.png)

Versi teks diagram yang sama:

```mermaid
flowchart TB
    user([Pengguna / Browser])

    subgraph vpc[VPC 10.0.0.0/16]
        subgraph pub[Public subnet AZ-a dan AZ-b]
            alb[Application Load Balancer<br/>HTTP :80]
            subgraph asg[Auto Scaling Group min 2, max 4]
                ec2a[EC2 AZ-a<br/>Express + Next.js]
                ec2b[EC2 AZ-b<br/>Express + Next.js]
            end
        end
        subgraph priv[Private subnet AZ-a dan AZ-b]
            rds[(RDS PostgreSQL<br/>tidak publik, terenkripsi)]
        end
    end

    s3[(S3 bucket foto<br/>private, SSE-S3)]
    sm[SSM Parameter Store<br/>password DB SecureString]
    cw[CloudWatch<br/>Logs dan Alarm]

    user -->|HTTP| alb
    alb -->|:3000| ec2a
    alb -->|:3000| ec2b
    ec2a -->|:5432 TLS| rds
    ec2b -->|:5432 TLS| rds
    ec2a & ec2b -->|ambil password| sm
    ec2a & ec2b -->|presigned URL| s3
    user -.->|upload / lihat foto via presigned URL| s3
    ec2a & ec2b -->|log| cw
```

Security group dibuat berantai: SG-ALB menerima port 80 dari internet, SG-App menerima port 3000 hanya dari SG-ALB, dan SG-DB menerima port 5432 hanya dari SG-App. Tidak ada port SSH yang dibuka.

## Layanan AWS yang digunakan

| Layanan | Peran | Alasan pemilihan |
|---|---|---|
| VPC, Subnet, Internet Gateway | Jaringan terisolasi dengan subnet publik dan privat di 2 AZ | Memisahkan lapisan yang boleh diakses internet dari database |
| Application Load Balancer | Pintu masuk tunggal, health check, distribusi trafik | Trafik otomatis dialihkan dari instance yang tidak sehat |
| EC2 + Auto Scaling Group | Menjalankan aplikasi di 2 AZ | Instance yang mati diganti otomatis, kapasitas bisa naik saat CPU tinggi |
| RDS PostgreSQL | Penyimpanan data laporan | Data tidak hilang saat instance EC2 diganti, backup otomatis, terkelola |
| S3 | Penyimpanan foto | Murah dan tahan lama; diakses lewat presigned URL sehingga bucket tetap private |
| SSM Parameter Store (SecureString) | Menyimpan password database terenkripsi KMS | Password dibuat acak saat deploy dan tidak pernah ada di kode. Secrets Manager tidak tersedia di Learner Lab |
| CloudWatch | Log aplikasi dan alarm (unhealthy host, 5xx) | Observabilitas saat pengujian kegagalan |
| CloudFormation | Infrastructure as Code | Deploy dan cleanup bisa diulang dengan satu perintah |

### Trade-off yang diambil

- **EC2 di public subnet, bukan private subnet + NAT Gateway.** NAT Gateway menambah biaya per jam. Risikonya ditekan dengan security group yang hanya menerima trafik dari ALB, tanpa SSH, dan IMDSv2 wajib. Untuk produksi, EC2 sebaiknya dipindah ke private subnet.
- **EC2 + ALB + RDS, bukan serverless (Lambda + API Gateway + DynamoDB).** Serverless lebih murah untuk trafik kecil, tetapi arsitektur ini memberi kontrol penuh atas runtime, memakai database relasional untuk filter dan pencarian, serta memperlihatkan mekanisme high availability secara eksplisit.
- **HTTP tanpa HTTPS.** Learner Lab tidak menyediakan domain dan sertifikat ACM. Koneksi ke RDS dan S3 tetap memakai TLS.
- **RDS Single-AZ.** Learner Lab tidak mendukung Multi-AZ. Di produksi, Multi-AZ dipakai agar database tetap tersedia saat satu AZ gagal.
- **SSM Parameter Store, bukan Secrets Manager.** Secrets Manager tidak diizinkan di Learner Lab. SecureString tetap terenkripsi KMS dan aksesnya diatur IAM, hanya tanpa rotasi otomatis.
- **Edit token, bukan sistem login.** Pembuat laporan menerima token acak saat membuat laporan. Server hanya menyimpan hash SHA-256-nya, dan token wajib dikirim untuk mengubah atau menghapus laporan.

## Struktur repository

```
backend/    Express API (Node.js 22), juga menyajikan hasil build frontend
frontend/   Next.js + Tailwind CSS, static export ke frontend/out
infra/      cloudformation.yaml, deploy.sh, cleanup.sh
tests/      skrip uji API, persistensi, failover, dan keamanan
```

## Endpoint API

| Method | Path | Keterangan |
|---|---|---|
| GET | `/api/health` | Liveness, dipakai health check ALB |
| GET | `/api/health/ready` | Cek koneksi database |
| GET | `/api/instance` | Instance ID dan AZ yang melayani request |
| GET | `/api/items` | Daftar laporan, query `type`, `status`, `q`, `limit`, `offset` |
| GET | `/api/items/:id` | Detail laporan |
| POST | `/api/items` | Buat laporan, mengembalikan `editToken` sekali saja |
| PUT | `/api/items/:id` | Ubah laporan, wajib header `X-Edit-Token` |
| DELETE | `/api/items/:id` | Hapus laporan dan fotonya, wajib header `X-Edit-Token` |
| POST | `/api/uploads/presign` | Presigned POST untuk upload foto ke S3 (jpeg, png, webp, maks 5 MB) |

Kode status: `400` validasi gagal, `401` token tidak ada, `403` token salah, `404` tidak ditemukan, `429` terlalu banyak request, `503` layanan belum siap.

## Menjalankan secara lokal

Butuh Node.js 22+ dan PostgreSQL (atau `docker compose up -d`).

```bash
cd frontend && npm ci && npm run build
cd ../backend && npm ci
cp .env.example .env   # sesuaikan koneksi database
node --env-file=.env src/server.js
```

Buka `http://localhost:3000`. Upload foto hanya aktif jika `S3_BUCKET` diisi.

Uji otomatis backend: `cd backend && npm test`.

## Deployment ke AWS Learner Lab

1. Buka Learner Lab, klik **Start Lab**, tunggu indikator hijau, lalu masuk ke AWS Console (region `us-east-1`).
2. Pastikan repository ini publik, karena instance EC2 melakukan `git clone` saat boot.
3. Buka **CloudShell**, lalu jalankan:
   ```bash
   git clone <url-repo> && cd <nama-repo>
   bash infra/deploy.sh <url-repo> main
   ```
   Alternatif lewat Console: **CloudFormation > Create stack > Upload a template file**, pilih `infra/cloudformation.yaml`, isi parameter `RepoUrl`, parameter lain biarkan default.
4. Tunggu sekitar 15 sampai 20 menit (RDS dan build aplikasi di EC2). Ambil URL dari output `AppUrl`.
5. Di **EC2 > Target Groups**, pastikan kedua target berstatus `healthy`.

Output stack: `AppUrl`, `AlbDnsName`, `PhotoBucketName`, `DbEndpoint`, `DbPasswordParam`, `AsgName`, `LogGroupName`, `TargetGroupArn`.

## Pengujian

Semua skrip membutuhkan `curl` dan `jq`, menerima URL aplikasi sebagai argumen pertama, dan menyimpan log ke `docs/evidence/` (salinan dari run terakhir ada di `evidence/logs/`).

```bash
URL=http://<AlbDnsName>

bash tests/api-test.sh $URL                    # seluruh endpoint, termasuk upload foto ke S3

bash tests/persistence-test.sh $URL create     # buat data penanda
#   terminate semua instance di ASG atau reboot RDS, tunggu target healthy lagi
bash tests/persistence-test.sh $URL verify     # data masih ada dan identik

ASG_NAME=lostfound-asg bash tests/failover-test.sh $URL 300 --terminate
#   request terus berjalan saat satu instance di-terminate, ASG membuat pengganti

DB_ENDPOINT=<DbEndpoint> PHOTO_BUCKET=<PhotoBucketName> INSTANCE_IP=<ip-publik-ec2> \
  bash tests/security-test.sh $URL             # token, validasi, injeksi, rate limit, akses langsung ditolak
```

| Skenario | Yang dibuktikan |
|---|---|
| Fungsionalitas | CRUD laporan, filter, pencarian, upload dan tampil foto |
| Persistensi | Data dan foto tetap ada setelah semua instance EC2 diganti |
| Failure dan recovery | ALB mengalihkan trafik ke instance sehat, ASG mengganti instance yang mati tanpa intervensi manual |
| Keamanan | RDS dan EC2 tidak bisa diakses langsung dari internet, objek S3 menolak akses tanpa signature, edit tanpa token ditolak, input tidak valid ditolak, SQL injection tidak berpengaruh, rate limiting aktif, tidak ada kredensial di repository |

### Bukti pengujian

Screenshot ada di [`evidence/screenshots/`](evidence/screenshots) dan log mentah tiap pengujian di [`evidence/logs/`](evidence/logs). Semua pengujian dijalankan dari AWS CloudShell.

| Pengujian | Hasil | Bukti |
|---|---|---|
| API (fungsionalitas) | 21 lolos, 0 gagal | [10-test-api-21-pass.jpg](evidence/screenshots/10-test-api-21-pass.jpg) |
| Failover | 220 dari 220 request sukses saat satu instance di-terminate | [11-test-failover-220-of-220.jpg](evidence/screenshots/11-test-failover-220-of-220.jpg), [04-asg-activity-history.jpg](evidence/screenshots/04-asg-activity-history.jpg) |
| Persistensi | Data tetap utuh setelah instance diganti ASG | [12-test-persistence-after-replacement.jpg](evidence/screenshots/12-test-persistence-after-replacement.jpg) |
| Keamanan | 29 lolos, 0 gagal | [13-test-security-29-pass.jpg](evidence/screenshots/13-test-security-29-pass.jpg), [07-security-config.jpg](evidence/screenshots/07-security-config.jpg) |
| Aplikasi | Daftar, form laporan, detail dengan foto dari S3 | [14](evidence/screenshots/14-app-home.png), [15](evidence/screenshots/15-app-new-report.png), [16](evidence/screenshots/16-app-detail-photo.png) |

## Cleanup

Setelah pengujian dan rekaman demo selesai:

```bash
bash infra/cleanup.sh
```

Skrip ini mengosongkan bucket foto, menghapus stack CloudFormation (VPC, ALB, ASG, EC2, RDS, S3, alarm) beserta parameter password di SSM, lalu menunggu sampai penghapusan selesai. Periksa kembali di Console bahwa tidak ada instance EC2, database RDS, atau load balancer yang tersisa, lalu klik **End Lab**.

## Keamanan kredensial

Repository ini tidak berisi access key, secret key, atau password. Instance EC2 memakai `LabInstanceProfile` untuk mengakses AWS, dan password database dibuat acak oleh `deploy.sh` lalu disimpan sebagai SSM SecureString.
