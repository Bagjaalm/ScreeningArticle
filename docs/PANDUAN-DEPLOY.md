# Panduan deploy Saring (Supabase + Vercel)

Butuh sekitar 15 menit. Kamu tidak perlu mengirim kunci rahasia apa pun ke chat.

## 1. Supabase (database + login)

1. Buka https://supabase.com, login, klik **New project**. Pilih region **Southeast Asia (Singapore)**, buat password database (simpan sendiri).
2. Setelah project siap, buka menu **SQL Editor** → **New query**.
3. Buka file [`supabase/migrations/20261204000000_init.sql`](../supabase/migrations/20261204000000_init.sql) di GitHub, klik **Raw**, salin semua isinya, tempel ke SQL Editor, lalu klik **Run**. Harus muncul "Success".
   - Lakukan hal yang sama untuk file migrasi berikutnya, urut sesuai nama: [`20261205000000_extraction_workspace.sql`](../supabase/migrations/20261205000000_extraction_workspace.sql) (menu **Extraction**), lalu [`20261213000000_raw_records.sql`](../supabase/migrations/20261213000000_raw_records.sql) (menyimpan data asli tiap artikel, termasuk daftar referensi, supaya export ke VOSviewer lengkap), lalu [`20261214000000_fast_rls.sql`](../supabase/migrations/20261214000000_fast_rls.sql) (biar review dengan puluhan ribu referensi tetap cepat), lalu [`20261214010000_fk_indexes.sql`](../supabase/migrations/20261214010000_fk_indexes.sql) (biar hapus import/review besar nggak timeout). Kalau database kamu sudah jalan sebelumnya, cukup jalankan file yang belum pernah dijalankan.
4. Buka **Project Settings → API** (atau **Data API / API Keys**). Catat dua nilai ini:
   - **Project URL** (contoh `https://abcd1234.supabase.co`)
   - **anon / publishable key**
   - (opsional) **service_role / secret key**: hanya untuk ditaruh di Vercel, supaya aplikasi bisa mengirim email undangan. Jangan dibagikan ke siapa pun.

## 2. Vercel (hosting)

1. Buka https://vercel.com, login pakai akun GitHub yang sama.
2. **Add New → Project** → pilih repo **ScreeningArticle** → **Import**.
3. Di bagian **Environment Variables**, isi:

   | Name | Value |
   | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL dari langkah 1.4 |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon / publishable key |
   | `SUPABASE_SERVICE_ROLE_KEY` | (opsional) service_role key, untuk email undangan |
   | `UNPAYWALL_EMAIL` | (opsional) email kamu, dipakai saat mencari PDF open access |

4. Klik **Deploy**. Setelah selesai kamu dapat alamat seperti `https://screening-article.vercel.app`.

## 3. Sambungkan login ke alamat Vercel

Di Supabase: **Authentication → URL Configuration**

- **Site URL**: alamat Vercel kamu, misalnya `https://screening-article.vercel.app`
- **Redirect URLs**: tambahkan `https://screening-article.vercel.app/**`

## 4. Coba

Buka alamat Vercel → **Create an account** → cek email untuk konfirmasi → buat review → impor file.

Catatan:
- Email bawaan Supabase dibatasi beberapa email per jam. Untuk tim besar, pasang SMTP sendiri di **Authentication → Emails → SMTP Settings**.
- Anggota yang diundang cukup daftar dengan email yang diundang; review langsung muncul.
