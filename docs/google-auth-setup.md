# Google Auth Setup (NimeWave)

Aplikasi ini **tidak lagi** membawa fallback hardcoded Google Web Client ID developer lama. Konfigurasi Google Auth harus pakai kredensial milik owner.

## Yang dipakai kode

- Native Android/iOS: `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` (Web OAuth Client ID dari Google Cloud project milikmu).
- Web: Supabase OAuth redirect (`supabase.auth.signInWithOAuth({ provider: "google" })`), dikonfigurasi di Supabase Dashboard, bukan dari client ID hardcoded di app.

## Langkah ganti ke akun Google Cloud milikmu

1. **Google Cloud Console** (project milikmu)
   - APIs & Services > OAuth consent screen: isi nama app **NimeWave**, logo, email support, domain.
   - APIs & Services > Credentials > Create Credentials > OAuth client ID.
   - Buat **Web application** client: simpan Client ID-nya untuk `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`.
   - Buat **Android** OAuth client: package aktif app (cek `app.config.ts` -> `androidPackage`, saat ini `com.nimewave.app`), SHA-1 dari keystore release/debug yang dipakai.
   - Kalau ada iOS: buat iOS OAuth client dengan bundle ID aktif.

2. **Supabase Dashboard** (project yang dipakai app)
   - Authentication > Providers > Google: enable, isi Client ID/Secret dari Google Cloud milikmu.
   - Pastikan Redirect URLs/Site URL sesuai (`nimewave://auth` dan domain web preview/prod yang dipakai).

3. **Env / CI secrets**
   - Set `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=<WEB_CLIENT_ID_MILIKMU>`.
   - Di GitHub Actions, set secret `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`; workflow sudah baca secret ini (fallback lama sudah dihapus).

4. **google-services.json (jika pakai Firebase/FCM/plugin yang membutuhkannya)**
   - Download dari Firebase Console project milikmu.
   - Letakkan sesuai kebutuhan build (biasanya `android/app/google-services.json` untuk prebuild/EAS atau root sesuai config).
   - Jangan commit secret yang tidak perlu; pakai secret management CI.

## Catatan

- Ganti Web Client ID saja tidak cukup kalau SHA-1/package Android OAuth client belum cocok.
- Ganti OAuth consent screen penting karena user melihat nama/logo di layar login Google.
- "Perlu database baru?" Tidak. Supabase Auth sudah mengelola user auth; profil app disimpan di Postgres Supabase yang sama.
