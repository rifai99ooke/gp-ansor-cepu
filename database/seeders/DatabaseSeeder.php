<?php

declare(strict_types=1);

namespace Database\Seeders;

use App\Models\Page;
use App\Models\Setting;
use App\Models\User;
use App\Services\PlaceholderAssetGenerator;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rules\Password;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        // Create the initial administrator before initializing site content.
        if (! User::query()->exists()) {
            User::query()->firstOrCreate(
                ['email' => (string) config('app.admin_email', 'admin@ansor.id')],
                function (): array {
                    $validated = Validator::make(
                        ['ADMIN_PASSWORD' => config('app.admin_password')],
                        ['ADMIN_PASSWORD' => ['required', 'string', Password::min(12)->mixedCase()->numbers()->symbols()]],
                        [],
                        ['ADMIN_PASSWORD' => 'ADMIN_PASSWORD'],
                    )->validate();

                    return [
                        'name' => (string) config('app.admin_name', 'Admin GP Ansor'),
                        'username' => (string) config('app.admin_username', 'admin'),
                        'password' => Hash::make($validated['ADMIN_PASSWORD']),
                        'email_verified_at' => now(),
                    ];
                }
            );
        }

        app(PlaceholderAssetGenerator::class)->generateCore();

        // Seed settings
        foreach (Setting::defaults() as $key => $value) {
            Setting::query()->firstOrCreate(
                ['key' => $key],
                ['value' => $value]
            );
        }
        Setting::clearCache();

        // Seed static pages (Visi & Misi, Program, Dokumen)
        $pagesData = [
            [
                'slug' => 'visi-misi',
                'title' => 'Visi & Misi',
                'subtitle' => 'Arah perjuangan, nilai dasar, dan cita-cita luhur Gerakan Pemuda Ansor dalam mencetak pemimpin masa depan.',
                'content' => <<<'HTML'
<h2>Visi Organisasi</h2>
<blockquote>Terwujudnya Gerakan Pemuda Ansor sebagai organisasi kepemudaan yang mandiri, berkarakter Ahlussunnah wal Jamaah, pelopor kemajuan masyarakat, dan penjaga keutuhan Negara Kesatuan Republik Indonesia.</blockquote>

<h2>Misi Organisasi</h2>
<ol>
  <li><strong>Internalisasi Nilai Keislaman dan Kebangsaan:</strong> Membentuk generasi muda Indonesia yang beriman, bertakwa, berakhlak mulia, berwawasan kebangsaan luas, dan menjunjung tinggi nilai kemanusiaan.</li>
  <li><strong>Penguatan Sistem Kaderisasi:</strong> Menyelenggarakan pendidikan dan pelatihan kepemimpinan berjenjang yang sistematis guna melahirkan kader pemimpin yang cakap, berintegritas, dan responsif terhadap perubahan zaman.</li>
  <li><strong>Kemandirian Ekonomi dan Inovasi:</strong> Mengembangkan potensi kewirausahaan, koperasi, ketahanan pangan, dan kecakapan digital bagi para kader serta masyarakat luas.</li>
  <li><strong>Pengabdian Sosial dan Kemanusiaan:</strong> Menghadirkan pelayanan kemasyarakatan di bidang pendidikan, kesehatan, advokasi hukum, pelestarian lingkungan, serta penanggulangan bencana.</li>
  <li><strong>Tata Kelola Organisasi Modern:</strong> Membangun manajemen kelembagaan yang transparan, akuntabel, dan terintegrasi dari tingkat pusat hingga ranting.</li>
</ol>
HTML,
            ],
            [
                'slug' => 'program',
                'title' => 'Program Strategis',
                'subtitle' => 'Rangkaian program unggulan GP Ansor di bidang kaderisasi, kemandirian ekonomi, literasi digital, dan pengabdian masyarakat.',
                'content' => <<<'HTML'
<h2>1. Kaderisasi & Kepemimpinan Berjenjang</h2>
<p>Penyelenggaraan pelatihan formal secara konsisten mulai dari Pelatihan Kepemimpinan Dasar (PKD), Pelatihan Kepemimpinan Lanjutan (PKL), hingga Pelatihan Kepemimpinan Nasional (PKN), serta Pendidikan dan Pelatihan Dasar (Diklatsar), Kursus Banser Lanjutan (Susbalan), dan Kursus Banser Pimpinan (Susbanpim).</p>

<h2>2. Pemberdayaan Ekonomi & Ketahanan Pangan</h2>
<p>Pengembangan jaringan koperasi kader, pendampingan UMKM pemuda, serta program pertanian dan perikanan terpadu untuk memperkuat kedaulatan pangan dari tingkat desa.</p>

<h2>3. Kemanusiaan, Lingkungan & Tanggap Bencana</h2>
<p>Pelayanan sosial melalui posko kemanusiaan, aksi donor darah, penghijauan kawasan pesisir dan hulu sungai, serta kesiapsiagaan relawan bencana di berbagai daerah rawan bencana.</p>

<h2>4. Literasi Digital & Advokasi Masyarakat</h2>
<p>Peningkatan kompetensi teknologi informasi bagi pemuda, kampanye internet sehat, serta layanan bantuan dan penyuluhan hukum gratis bagi warga yang membutuhkan.</p>
HTML,
            ],
            [
                'slug' => 'dokumen',
                'title' => 'Dokumen & Pedoman Organisasi',
                'subtitle' => 'Referensi Peraturan Dasar, Peraturan Rumah Tangga, dan pedoman penyelenggaraan administrasi serta kaderisasi GP Ansor.',
                'content' => <<<'HTML'
<h2>Daftar Dokumen Resmi Organisasi</h2>
<p>Berikut adalah ringkasan dokumen pedoman utama yang menjadi rujukan tata kelola organisasi di seluruh tingkatan kepengurusan Gerakan Pemuda Ansor:</p>
<table>
  <thead>
    <tr>
      <th>Nama Dokumen</th>
      <th>Kategori</th>
      <th>Keterangan</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><strong>Peraturan Dasar & Peraturan Rumah Tangga (PD/PRT)</strong></td>
      <td>Konstitusi Organisasi</td>
      <td>Landasan utama organisasi hasil Kongres GP Ansor.</td>
    </tr>
    <tr>
      <td><strong>Peraturan Organisasi (PO) Sistem Kaderisasi</strong></td>
      <td>Kaderisasi</td>
      <td>Pedoman pelaksanaan PKD, PKL, PKN, dan Diklatsar Banser.</td>
    </tr>
    <tr>
      <td><strong>Pedoman Administrasi & Kesekretariatan</strong></td>
      <td>Tata Kelola</td>
      <td>Standar surat-menyurat, atribut, dan pengarsipan organisasi.</td>
    </tr>
    <tr>
      <td><strong>Peraturan Organisasi Korps Banser</strong></td>
      <td>Kelembagaan</td>
      <td>Pedoman satuan koordinasi dan satuan khusus Banser.</td>
    </tr>
  </tbody>
</table>
<p>Untuk permohonan salinan resmi dokumen cetak maupun digital bagi jajaran pengurus wilayah dan cabang, silakan menghubungi Sekretariat Pimpinan Pusat melalui halaman <a href="/hubungi-kami">Hubungi Kami</a>.</p>
HTML,
            ],
        ];

        foreach ($pagesData as $page) {
            Page::query()->firstOrCreate(
                ['slug' => $page['slug']],
                $page
            );
        }
    }
}
