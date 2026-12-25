import { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, ClipboardPaste, FileSpreadsheet, Upload, X } from 'lucide-react';
import { apiFetch } from '../lib/api';

export type ImportEntity = 'departments' | 'programs' | 'instructors' | 'courses' | 'rooms';

interface ColumnSpec {
  key: string;
  label: string;
  required?: boolean;
  aliases: string[];
}

const ENTITY_SPECS: Record<
  ImportEntity,
  { title: string; columns: ColumnSpec[]; samplePaste: string }
> = {
  departments: {
    title: 'Bölümler',
    columns: [
      { key: 'name', label: 'Bölüm Adı', required: true, aliases: ['bölüm adı', 'bolum adi', 'ad', 'name', 'bölüm'] },
      { key: 'code', label: 'Bölüm Kodu', required: true, aliases: ['bölüm kodu', 'bolum kodu', 'kod', 'code'] },
      { key: 'color_hex', label: 'Renk (#HEX)', aliases: ['renk', 'color', 'color_hex'] },
    ],
    samplePaste: 'Bölüm Adı\tBölüm Kodu\tRenk\nMotorlu Araçlar\tMOT-ARC\t#059669',
  },
  programs: {
    title: 'Programlar',
    columns: [
      { key: 'department_code', label: 'Bölüm Kodu/Adı', required: true, aliases: ['bölüm kodu', 'bölüm', 'bolum', 'department_code'] },
      { key: 'name', label: 'Program Adı', required: true, aliases: ['program adı', 'program adi', 'ad', 'name'] },
      { key: 'code', label: 'Program Kodu', required: true, aliases: ['program kodu', 'kod', 'code'] },
      { key: 'grade_level', label: 'Sınıf (1-4)', aliases: ['sınıf', 'sinif', 'grade_level'] },
      { key: 'education_type', label: 'Öğretim (NO/IO)', aliases: ['öğretim', 'ogretim', 'tür', 'education_type'] },
      { key: 'student_count', label: 'Öğrenci Sayısı', aliases: ['öğrenci', 'ogrenci', 'mevcut', 'student_count'] },
    ],
    samplePaste: 'Bölüm Kodu\tProgram Adı\tProgram Kodu\tSınıf\tÖğretim\tÖğrenci\nELK-ENR\tElektrik 2. Sınıf (NÖ)\tELK-2N\t2\tNO\t40',
  },
  instructors: {
    title: 'Öğretim Elemanları',
    columns: [
      { key: 'title', label: 'Unvan', aliases: ['unvan', 'ünvan', 'title'] },
      { key: 'full_name', label: 'Ad Soyad', required: true, aliases: ['ad soyad', 'adı soyadı', 'isim', 'full_name'] },
      { key: 'department_code', label: 'Bölüm Kodu/Adı', aliases: ['bölüm', 'bolum', 'bölüm kodu', 'department_code'] },
      { key: 'email', label: 'E-posta', aliases: ['e-posta', 'eposta', 'email', 'mail'] },
      { key: 'phone', label: 'Telefon', aliases: ['telefon', 'tel', 'phone'] },
      { key: 'max_daily_tasks', label: 'Günlük Max Görev', aliases: ['max görev', 'günlük max', 'max_daily_tasks'] },
    ],
    samplePaste: 'Unvan\tAd Soyad\tBölüm\tE-posta\tTelefon\nÖğr. Gör.\tDeniz Aydın\tELK-ENR\tdeniz.aydin@comu.edu.tr\t0532 111 22 33',
  },
  courses: {
    title: 'Dersler',
    columns: [
      { key: 'code', label: 'Ders Kodu', required: true, aliases: ['ders kodu', 'kod', 'code'] },
      { key: 'name', label: 'Ders Adı', required: true, aliases: ['ders adı', 'ders adi', 'ad', 'name'] },
      { key: 'program_code', label: 'Program Kodu/Adı', required: true, aliases: ['program', 'program kodu', 'program_code'] },
      { key: 'instructor_names', label: 'Hoca Adı', aliases: ['hoca', 'öğretim elemanı', 'instructor_names'] },
      { key: 'student_count', label: 'Öğrenci Sayısı', aliases: ['öğrenci', 'mevcut', 'student_count'] },
      { key: 'exam_duration_min', label: 'Süre (dk)', aliases: ['süre', 'sure', 'dk', 'exam_duration_min'] },
      { key: 'exam_type', label: 'Sınav Türü', aliases: ['tür', 'tur', 'sınav türü', 'exam_type'] },
    ],
    samplePaste: 'Ders Kodu\tDers Adı\tProgram Kodu\tHoca\tÖğrenci\tSüre\tSınav Türü\nYEK105\tEnerji Depolama\tYEK-1\tEmrah Oğuz\t42\t60\tYazılı',
  },
  rooms: {
    title: 'Derslikler',
    columns: [
      { key: 'building', label: 'Bina', aliases: ['bina', 'building'] },
      { key: 'code', label: 'Salon Kodu', required: true, aliases: ['salon kodu', 'kod', 'code'] },
      { key: 'name', label: 'Salon Adı', aliases: ['salon adı', 'ad', 'name'] },
      { key: 'room_type', label: 'Tip', aliases: ['tip', 'tür', 'room_type'] },
      { key: 'normal_capacity', label: 'Normal Kapasite', aliases: ['normal kapasite', 'normal', 'normal_capacity'] },
      { key: 'exam_capacity', label: 'Sınav Kapasitesi', required: true, aliases: ['sınav kapasitesi', 'sinav kapasitesi', 'kapasite', 'exam_capacity'] },
      { key: 'features', label: 'Özellikler', aliases: ['özellikler', 'ozellikler', 'donanım', 'features'] },
    ],
    samplePaste: 'Bina\tSalon Kodu\tSalon Adı\tTip\tNormal Kapasite\tSınav Kapasitesi\tÖzellikler\nAna Bina\tD-201\tDerslik 201\tDerslik\t44\t24\tProjeksiyon, Klima',
  },
};

function normalizeHeader(h: string): string {
  return h.trim().toLocaleLowerCase('tr-TR').replace(/\s+/g, ' ');
}

function autoMapHeaders(rawHeaders: string[], specs: ColumnSpec[]): Record<string, string> {
  const mapping: Record<string, string> = {};
  for (const spec of specs) {
    const match = rawHeaders.find((rh) => {
      const norm = normalizeHeader(rh);
      return norm === spec.key || spec.aliases.some((a) => normalizeHeader(a) === norm);
    });
    if (match) mapping[spec.key] = match;
  }
  return mapping;
}

interface ExcelImportModalProps {
  entity: ImportEntity;
  onClose: () => void;
  onImported: () => void;
}

export function ExcelImportModal({ entity, onClose, onImported }: ExcelImportModalProps) {
  const spec = ENTITY_SPECS[entity];
  const [tab, setTab] = useState<'file' | 'paste'>('file');
  const [pasteText, setPasteText] = useState('');
  const [rawHeaders, setRawHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Record<string, unknown>[]>([]);
  const [colMap, setColMap] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{
    imported: number;
    failed: number;
    errors: Array<{ row: number; message: string }>;
  } | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);

  const loadRows = (rows: Record<string, unknown>[]) => {
    setResult(null);
    setParseError(null);
    if (!rows.length) {
      setParseError('Aktarılacak veri satırı bulunamadı.');
      setRawHeaders([]);
      setRawRows([]);
      return;
    }
    const headers = Object.keys(rows[0]);
    setRawHeaders(headers);
    setRawRows(rows);
    setColMap(autoMapHeaders(headers, spec.columns));
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.csv') || lower.endsWith('.tsv') || lower.endsWith('.txt')) {
        const text = await file.text();
        const lines = text
          .replace(/^\uFEFF/, '')
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        if (lines.length < 2) {
          setParseError('CSV dosyasında en az 1 başlık ve 1 veri satırı olmalıdır.');
          return;
        }
        const delimiter = lines[0].includes('\t') ? '\t' : lines[0].includes(';') ? ';' : ',';
        const headers = lines[0].split(delimiter).map((h) => h.replace(/^"|"$/g, '').trim());
        const json: Record<string, unknown>[] = [];
        for (let i = 1; i < lines.length; i++) {
          const cells = lines[i].split(delimiter);
          const obj: Record<string, unknown> = {};
          headers.forEach((h, idx) => {
            obj[h] = (cells[idx] ?? '').replace(/^"|"$/g, '').trim();
          });
          json.push(obj);
        }
        loadRows(json);
        return;
      }

      const ExcelJS = (await import('exceljs')).default;
      const buf = await file.arrayBuffer();
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buf);
      const ws = wb.worksheets[0];
      if (!ws) {
        setParseError('Excel dosyasında çalışma sayfası bulunamadı.');
        return;
      }
      const headers: string[] = [];
      const json: Record<string, unknown>[] = [];
      ws.eachRow((row, rowNumber) => {
        const vals = Array.isArray(row.values) ? row.values.slice(1) : [];
        if (rowNumber === 1) {
          vals.forEach((v, idx) => {
            const label = String(v ?? '').trim() || `Sütun ${idx + 1}`;
            headers.push(label);
          });
        } else {
          const obj: Record<string, unknown> = {};
          let hasAny = false;
          headers.forEach((h, idx) => {
            const raw = vals[idx];
            const cellVal =
              raw && typeof raw === 'object' && 'text' in raw
                ? String((raw as { text?: unknown }).text ?? '')
                : raw && typeof raw === 'object' && 'result' in raw
                  ? String((raw as { result?: unknown }).result ?? '')
                  : String(raw ?? '');
            const trimmed = cellVal.trim();
            if (trimmed) hasAny = true;
            obj[h] = trimmed;
          });
          if (hasAny) json.push(obj);
        }
      });
      loadRows(json);
    } catch {
      setParseError('Dosya okunamadı. Geçerli bir .xlsx veya .csv dosyası seçin.');
    }
  };

  const handleParsePaste = () => {
    const lines = pasteText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) {
      setParseError('En az 1 başlık satırı ve 1 veri satırı yapıştırın.');
      return;
    }
    const delimiter = lines[0].includes('\t') ? '\t' : lines[0].includes(';') ? ';' : ',';
    const headers = lines[0].split(delimiter).map((h) => h.trim());
    const rows: Record<string, unknown>[] = [];
    for (let i = 1; i < lines.length; i++) {
      const cells = lines[i].split(delimiter);
      const obj: Record<string, unknown> = {};
      headers.forEach((h, idx) => {
        obj[h] = (cells[idx] ?? '').trim();
      });
      rows.push(obj);
    }
    loadRows(rows);
  };

  const mappedRows = useMemo(() => {
    return rawRows.map((row) => {
      const out: Record<string, unknown> = {};
      for (const col of spec.columns) {
        const srcHeader = colMap[col.key];
        out[col.key] = srcHeader ? row[srcHeader] : '';
      }
      return out;
    });
  }, [rawRows, colMap, spec.columns]);

  const invalidRowIndices = useMemo(() => {
    const bad = new Set<number>();
    mappedRows.forEach((r, idx) => {
      for (const col of spec.columns) {
        if (col.required && String(r[col.key] ?? '').trim() === '') {
          bad.add(idx);
        }
      }
    });
    return bad;
  }, [mappedRows, spec.columns]);

  const handleImport = async () => {
    setSubmitting(true);
    try {
      const res = await apiFetch<{
        imported: number;
        failed: number;
        errors: Array<{ row: number; message: string }>;
      }>('/api/academic/import', {
        method: 'POST',
        body: JSON.stringify({ entity, rows: mappedRows }),
      });
      setResult(res);
      if (res.imported > 0) {
        onImported();
      }
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Aktarım başarısız oldu.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="surface-card w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-5 h-5 text-[var(--text-secondary)]" />
            <div>
              <h2 className="text-[16px] font-bold">Excel / CSV Toplu Aktarım — {spec.title}</h2>
              <p className="text-[12px] text-[var(--text-secondary)]">
                .xlsx / .csv dosyası yükleyin veya Excel'den kopyalayıp yapıştırın.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {/* Source Switcher */}
          <div className="inline-flex p-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
            <button
              type="button"
              onClick={() => setTab('file')}
              className={`px-3 py-1.5 rounded-md text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                tab === 'file' ? 'bg-[var(--bg-surface)] border border-[var(--border-hairline)]' : 'text-[var(--text-secondary)]'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              Dosya Seç (.xlsx / .csv)
            </button>
            <button
              type="button"
              onClick={() => setTab('paste')}
              className={`px-3 py-1.5 rounded-md text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                tab === 'paste' ? 'bg-[var(--bg-surface)] border border-[var(--border-hairline)]' : 'text-[var(--text-secondary)]'
              }`}
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              Excel'den Yapıştır
            </button>
          </div>

          {tab === 'file' ? (
            <label className="block border border-dashed border-[var(--border-hairline)] rounded-xl p-6 text-center cursor-pointer hover:bg-[var(--bg-subtle)]/50 transition-colors">
              <Upload className="w-6 h-6 mx-auto text-[var(--text-secondary)] mb-2" />
              <div className="text-[13px] font-semibold">Excel (.xlsx, .xls) veya CSV dosyası seçin</div>
              <div className="text-[11px] text-[var(--text-secondary)] mt-1">
                Türkçe sütun başlıkları otomatik eşleştirilir.
              </div>
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={(e) => handleFile(e.target.files?.[0])}
              />
            </label>
          ) : (
            <div className="space-y-2">
              <textarea
                rows={5}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={spec.samplePaste}
                className="input-field w-full p-3 text-[12px] font-mono"
              />
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setPasteText(spec.samplePaste)}
                  className="text-[12px] text-[var(--semantic-info)] hover:underline cursor-pointer"
                >
                  Örnek şablonu doldur
                </button>
                <button
                  type="button"
                  onClick={handleParsePaste}
                  className="px-3.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[12px] font-semibold hover:bg-[var(--bg-surface)] cursor-pointer"
                >
                  Tabloyu Önizle
                </button>
              </div>
            </div>
          )}

          {parseError && (
            <div className="p-3 rounded-lg bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)] text-[12px] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {parseError}
            </div>
          )}

          {/* Column Mapping */}
          {rawHeaders.length > 0 && (
            <div className="space-y-3">
              <div className="text-[13px] font-bold">Sütun Eşleştirme</div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {spec.columns.map((col) => (
                  <div key={col.key}>
                    <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                      {col.label} {col.required ? '*' : ''}
                    </label>
                    <select
                      value={colMap[col.key] || ''}
                      onChange={(e) => setColMap((m) => ({ ...m, [col.key]: e.target.value }))}
                      className="input-field w-full h-8 px-2 text-[12px]"
                    >
                      <option value="">— Eşleştirilmedi —</option>
                      {rawHeaders.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>

              {/* Preview Table */}
              <div className="flex items-center justify-between pt-2">
                <div className="text-[13px] font-bold tabular-nums">
                  Önizleme ({mappedRows.length} satır
                  {invalidRowIndices.size > 0 ? `, ${invalidRowIndices.size} eksik zorunlu alan` : ''})
                </div>
              </div>
              <div className="border border-[var(--border-hairline)] rounded-lg overflow-x-auto max-h-56">
                <table className="w-full text-[12px] text-left border-collapse">
                  <thead className="bg-[var(--bg-subtle)] sticky top-0">
                    <tr>
                      <th className="px-2.5 py-2 font-semibold border-b border-[var(--border-hairline)]">#</th>
                      {spec.columns.map((c) => (
                        <th key={c.key} className="px-2.5 py-2 font-semibold border-b border-[var(--border-hairline)]">
                          {c.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-hairline)]">
                    {mappedRows.slice(0, 50).map((row, idx) => (
                      <tr
                        key={idx}
                        className={invalidRowIndices.has(idx) ? 'bg-[var(--semantic-danger-bg)]' : ''}
                      >
                        <td className="px-2.5 py-1.5 tabular-nums text-[var(--text-secondary)]">{idx + 1}</td>
                        {spec.columns.map((c) => (
                          <td key={c.key} className="px-2.5 py-1.5 truncate max-w-[180px]">
                            {String(row[c.key] ?? '') || '—'}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {result && (
            <div className="p-3.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] space-y-2 text-[12px]">
              <div className="flex items-center gap-2 font-semibold text-[var(--semantic-success)]">
                <CheckCircle2 className="w-4 h-4" />
                {result.imported} kayıt başarıyla aktarıldı
                {result.failed > 0 ? `, ${result.failed} satır atlandı.` : '.'}
              </div>
              {result.errors.length > 0 && (
                <ul className="list-disc pl-5 text-[var(--semantic-danger)] space-y-0.5 max-h-28 overflow-y-auto">
                  {result.errors.map((e, idx) => (
                    <li key={idx}>
                      Satır {e.row}: {e.message}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[var(--border-hairline)] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-lg border border-[var(--border-hairline)] text-[13px] font-medium hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            Kapat
          </button>
          <button
            type="button"
            disabled={submitting || mappedRows.length === 0}
            onClick={handleImport}
            className="btn-lime h-9 px-4 text-[13px] cursor-pointer"
          >
            {submitting ? 'Aktarılıyor...' : `${mappedRows.length} Satırı İçe Aktar`}
          </button>
        </div>
      </div>
    </div>
  );
}
