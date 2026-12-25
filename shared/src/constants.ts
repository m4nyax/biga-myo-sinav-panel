export const LOGO_ASSETS = {
  light: '/assets/logo/biga-myo-light.png',
  dark: '/assets/logo/biga-myo-dark.png',
  printOfficial: '/assets/logo/biga-myo-print-official.png',
  printMono: '/assets/logo/biga-myo-print-mono.png',
  favicon: '/assets/logo/favicon.png',
  original: '/assets/logo/biga-myo-original.jpg',
} as const;

export type LogoMode = 'redesigned' | 'original';
export type ThemePref = 'light' | 'dark';
export type DocTheme = 'corporate' | 'odak' | 'mono';
export type UserRole = 'admin' | 'department_head' | 'instructor' | 'viewer';
export type EducationType = 'NO' | 'IO';
export type ExamType = 'written' | 'practical' | 'project' | 'oral' | 'jury';
export type RoomType = 'classroom' | 'amphitheater' | 'computer_lab' | 'drawing_lab' | 'workshop';
export type RoomStatus = 'active' | 'maintenance' | 'closed';
export type SemesterName = 'Güz' | 'Bahar' | 'Yaz';
export type ExamKind = 'Vize' | 'Final' | 'Bütünleme' | 'Mazeret';
export type DraftStatus = 'draft' | 'published';
export type InvigilatorRole = 'primary' | 'assistant' | 'jury';

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Yönetici',
  department_head: 'Bölüm Başkanı',
  instructor: 'Öğretim Elemanı',
  viewer: 'İzleyici',
};

export const EXAM_TYPE_LABELS: Record<ExamType, string> = {
  written: 'Yazılı',
  practical: 'Uygulamalı',
  project: 'Proje',
  oral: 'Sözlü',
  jury: 'Jüri',
};

export const ROOM_TYPE_LABELS: Record<RoomType, string> = {
  classroom: 'Derslik',
  amphitheater: 'Amfi',
  computer_lab: 'Bilgisayar Labı',
  drawing_lab: 'Çizim Salonu',
  workshop: 'Atölye',
};

export const DOC_THEME_LABELS: Record<DocTheme, string> = {
  corporate: 'Resmi Kurumsal',
  odak: 'Odak / Stüdyo',
  mono: 'Ekonomik Siyah-Beyaz',
};

export const DEFAULT_INSTITUTION_RULES = `1. Öğrenciler sınav saatinden en az 15 dakika önce kimlik belgeleriyle birlikte ilan edilen salonda hazır bulunmalıdır.
2. Sınav salonlarına cep telefonu, akıllı saat ve benzeri elektronik iletişim cihazlarıyla girilmesi yasaktır.
3. Sınavın ilk 15 dakikasında salondan çıkış yapılamaz; ilk 15 dakikadan sonra gelen öğrenciler sınava alınmaz.
4. Oturma düzeni gözetmen öğretim elemanı tarafından belirlenir.`;

export const DEFAULT_SIGNATORIES = [
  { role: 'Hazırlayan', title: 'Öğr. Gör.', name: 'Emrah Oğuz' },
  { role: 'Bölüm Başkanı', title: 'Dr. Öğr. Üyesi', name: 'Bölüm Başkanı' },
  { role: 'Onay', title: 'Müdür', name: 'Yüksekokul Müdürü' },
];

export function formatTrDate(iso: string): string {
  const [y, m, d] = (iso || '').split('-');
  return d && m && y ? `${d}.${m}.${y}` : iso;
}

export function escapeIcsText(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}
