import type Database from 'better-sqlite3';
import crypto from 'node:crypto';
import { writeAuditLog } from '../utils/audit.js';

function randomToken(bytes = 12): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function seedBigaMyoDemoData(
  db: Database.Database,
  actor: { id: number | null; full_name: string }
): { seeded: boolean; message: string } {
  const existingDepts = db
    .prepare('SELECT COUNT(*) as c FROM departments WHERE deleted_at IS NULL')
    .get() as { c: number };

  if (existingDepts.c > 0) {
    return { seeded: false, message: 'Veritabanında zaten veri bulunuyor.' };
  }

  const runTx = db.transaction(() => {
    // 1. Departments
    const deptStmt = db.prepare(
      'INSERT INTO departments (name, code, color_hex, sort_order) VALUES (?, ?, ?, ?)'
    );
    const dEnerji = Number(deptStmt.run('Elektrik ve Enerji', 'ELK-ENR', '#2563EB', 1).lastInsertRowid);
    const dMakine = Number(deptStmt.run('Makine ve Metal Teknolojileri', 'MAK-MET', '#059669', 2).lastInsertRowid);
    const dElekOtom = Number(deptStmt.run('Elektronik ve Otomasyon', 'ELK-OTO', '#D97706', 3).lastInsertRowid);
    const dBilgisayar = Number(deptStmt.run('Bilgisayar Teknolojileri', 'BLG-TEK', '#7C3AED', 4).lastInsertRowid);

    // 2. Programs
    const progStmt = db.prepare(
      'INSERT INTO programs (department_id, name, code, grade_level, education_type, student_count) VALUES (?, ?, ?, ?, ?, ?)'
    );
    const pYen1 = Number(progStmt.run(dEnerji, 'Yenilenebilir Enerji Kaynakları 1. Sınıf', 'YEK-1', 1, 'NO', 42).lastInsertRowid);
    const pYen2 = Number(progStmt.run(dEnerji, 'Yenilenebilir Enerji Kaynakları 2. Sınıf', 'YEK-2', 2, 'NO', 36).lastInsertRowid);
    const pElk1 = Number(progStmt.run(dEnerji, 'Elektrik 1. Sınıf (NÖ)', 'ELK-1N', 1, 'NO', 48).lastInsertRowid);
    const pMek1 = Number(progStmt.run(dElekOtom, 'Mekatronik 1. Sınıf (NÖ)', 'MEK-1N', 1, 'NO', 44).lastInsertRowid);
    const pMak1 = Number(progStmt.run(dMakine, 'Makine 1. Sınıf (NÖ)', 'MAK-1N', 1, 'NO', 46).lastInsertRowid);
    const pBlg1 = Number(progStmt.run(dBilgisayar, 'Bilgisayar Programcılığı 1. Sınıf (NÖ)', 'BLG-1N', 1, 'NO', 52).lastInsertRowid);

    // 3. Instructors (including Öğr. Gör. Emrah Oğuz)
    const instStmt = db.prepare(`
      INSERT INTO instructors (title, full_name, department_id, email, phone, can_invigilate, exempt_reason, max_daily_tasks, availability_token, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const iEmrah = Number(
      instStmt.run('Öğr. Gör.', 'Emrah Oğuz', dEnerji, 'emrah.oguz@comu.edu.tr', '0532 000 00 01', 1, null, 2, randomToken(), 'Sınav koordinatörü').lastInsertRowid
    );
    const iMurat = Number(
      instStmt.run('Dr. Öğr. Üyesi', 'Murat Yılmaz', dEnerji, 'murat.yilmaz@comu.edu.tr', '0532 000 00 02', 1, null, 2, randomToken(), 'Bölüm Başkanı').lastInsertRowid
    );
    const iSelin = Number(
      instStmt.run('Öğr. Gör.', 'Selin Kaya', dElekOtom, 'selin.kaya@comu.edu.tr', '0532 000 00 03', 1, null, 2, randomToken(), null).lastInsertRowid
    );
    const iAhmet = Number(
      instStmt.run('Öğr. Gör.', 'Ahmet Demir', dMakine, 'ahmet.demir@comu.edu.tr', '0532 000 00 04', 1, null, 2, randomToken(), null).lastInsertRowid
    );
    const iZeynep = Number(
      instStmt.run('Öğr. Gör.', 'Zeynep Arslan', dBilgisayar, 'zeynep.arslan@comu.edu.tr', '0532 000 00 05', 1, null, 2, randomToken(), null).lastInsertRowid
    );
    const iHakan = Number(
      instStmt.run('Doç. Dr.', 'Hakan Çelik', dMakine, 'hakan.celik@comu.edu.tr', '0532 000 00 06', 0, 'İdari görev muafiyeti', 1, randomToken(), 'Yönetim kurulu üyesi').lastInsertRowid
    );

    db.prepare('UPDATE departments SET head_instructor_id = ? WHERE id = ?').run(iMurat, dEnerji);
    db.prepare('UPDATE departments SET head_instructor_id = ? WHERE id = ?').run(iHakan, dMakine);

    // 4. Common course groups
    const cgStmt = db.prepare('INSERT INTO common_course_groups (name, code, color_hex) VALUES (?, ?, ?)');
    const cgTd = Number(cgStmt.run('Türk Dili I (Ortak)', 'ORTAK-TD', '#2563EB').lastInsertRowid);
    const cgInk = Number(cgStmt.run('Atatürk İlkeleri ve İnkılap Tarihi I', 'ORTAK-INK', '#2563EB').lastInsertRowid);
    const cgYd = Number(cgStmt.run('Yabancı Dil I (Ortak)', 'ORTAK-YD', '#2563EB').lastInsertRowid);

    // 5. Rooms
    const roomStmt = db.prepare(`
      INSERT INTO rooms (building, code, name, room_type, normal_capacity, exam_capacity, features_json, status, rows_count, cols_count)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
    `);
    const rA101 = Number(roomStmt.run('Ana Bina', 'D-101', 'Derslik 101', 'classroom', 48, 28, JSON.stringify(['Projeksiyon', 'Klima']), 7, 4).lastInsertRowid);
    const rA102 = Number(roomStmt.run('Ana Bina', 'D-102', 'Derslik 102', 'classroom', 48, 28, JSON.stringify(['Projeksiyon']), 7, 4).lastInsertRowid);
    const rAmfi1 = Number(roomStmt.run('Ana Bina', 'AMFİ-1', '1 Nolu Amfi', 'amphitheater', 110, 60, JSON.stringify(['Projeksiyon', 'Ses Sistemi']), 10, 6).lastInsertRowid);
    const rLab1 = Number(roomStmt.run('Lab Bloğu', 'BLG-LAB1', 'Bilgisayar Laboratuvarı 1', 'computer_lab', 36, 30, JSON.stringify(['Bilgisayar', 'Projeksiyon']), 6, 5).lastInsertRowid);
    const rAtolye = Number(roomStmt.run('Atölye Bloğu', 'AT-01', 'Yenilenebilir Enerji Atölyesi', 'workshop', 32, 24, JSON.stringify(['Atölye', 'Güç Kaynağı']), 4, 6).lastInsertRowid);
    const rCizim = Number(roomStmt.run('Ana Bina', 'CZM-01', 'Teknik Çizim Salonu', 'drawing_lab', 40, 26, JSON.stringify(['Çizim Masası']), 5, 5).lastInsertRowid);

    // 6. Courses
    const courseStmt = db.prepare(`
      INSERT INTO courses (code, name, program_id, instructor_ids_json, student_count, exam_duration_min, exam_type, common_group_id, rule_tags_json, required_room_tags_json, semester_label)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Güz')
    `);
    const cGunes = Number(courseStmt.run('YEK101', 'Güneş Enerjisi Sistemleri', pYen1, JSON.stringify([iEmrah]), 42, 60, 'written', null, JSON.stringify(['Hesap Makinesi Serbest']), JSON.stringify([])).lastInsertRowid);
    const cRuzgar = Number(courseStmt.run('YEK203', 'Rüzgar Türbinleri ve Bakımı', pYen2, JSON.stringify([iEmrah]), 36, 60, 'practical', null, JSON.stringify([]), JSON.stringify(['Atölye'])).lastInsertRowid);
    const cDevre = Number(courseStmt.run('ELK103', 'Doğru Akım Devre Analizi', pElk1, JSON.stringify([iMurat]), 48, 90, 'written', null, JSON.stringify(['Hesap Makinesi Serbest']), JSON.stringify([])).lastInsertRowid);
    const cPlc = Number(courseStmt.run('MEK105', 'Programlanabilir Lojik Kontrol (PLC)', pMek1, JSON.stringify([iSelin]), 44, 60, 'practical', null, JSON.stringify([]), JSON.stringify(['Bilgisayar'])).lastInsertRowid);
    const cTeknikResim = Number(courseStmt.run('MAK101', 'Teknik Resim', pMak1, JSON.stringify([iAhmet]), 46, 90, 'written', null, JSON.stringify([]), JSON.stringify(['Çizim Masası'])).lastInsertRowid);
    const cAlgoritma = Number(courseStmt.run('BLG101', 'Algoritma ve Programlama I', pBlg1, JSON.stringify([iZeynep]), 52, 90, 'written', null, JSON.stringify([]), JSON.stringify(['Bilgisayar'])).lastInsertRowid);
    const cTdYen = Number(courseStmt.run('TD101', 'Türk Dili I', pYen1, JSON.stringify([iEmrah]), 42, 45, 'written', cgTd, JSON.stringify([]), JSON.stringify([])).lastInsertRowid);
    const cTdElk = Number(courseStmt.run('TD101', 'Türk Dili I', pElk1, JSON.stringify([iMurat]), 48, 45, 'written', cgTd, JSON.stringify([]), JSON.stringify([])).lastInsertRowid);
    const cInkMek = Number(courseStmt.run('AIT101', 'Atatürk İlkeleri ve İnkılap Tarihi I', pMek1, JSON.stringify([iSelin]), 44, 45, 'written', cgInk, JSON.stringify([]), JSON.stringify([])).lastInsertRowid);
    const cYdBlg = Number(courseStmt.run('YD101', 'Yabancı Dil I', pBlg1, JSON.stringify([iZeynep]), 52, 45, 'written', cgYd, JSON.stringify([]), JSON.stringify([])).lastInsertRowid);

    // 7. Active Exam Term
    const termId = Number(
      db.prepare(`
        INSERT INTO exam_terms (academic_year, semester, exam_kind, start_date, end_date, excluded_dates_json, session_times_json, break_minutes, is_active)
        VALUES ('2025-2026', 'Güz', 'Vize', '2025-11-10', '2025-11-14', '[]', '["09:00","10:30","13:30","15:00"]', 15, 1)
      `).run().lastInsertRowid
    );

    // 8. Initial Schedule Draft
    const draftId = Number(
      db.prepare(`
        INSERT INTO schedule_drafts (term_id, name, version_label, status, public_code, created_by)
        VALUES (?, '2025-2026 Güz Vize Ana Taslak', 'v1.0', 'draft', ?, ?)
      `).run(termId, `BMYO-${randomToken(3).toUpperCase()}`, actor.id).lastInsertRowid
    );

    // 9. Sample Scheduled Exams (clean, conflict-free starter)
    const examStmt = db.prepare(`
      INSERT INTO exams (draft_id, course_id, common_group_id, exam_date, start_time, duration_min, is_pinned)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const allocStmt = db.prepare(
      'INSERT INTO exam_room_allocations (exam_id, room_id, allocated_count, sort_order) VALUES (?, ?, ?, ?)'
    );
    const invigStmt = db.prepare(
      'INSERT INTO exam_invigilators (exam_id, room_id, instructor_id, role) VALUES (?, ?, ?, ?)'
    );

    const e1 = Number(examStmt.run(draftId, cGunes, null, '2025-11-10', '09:00', 60, 1).lastInsertRowid);
    allocStmt.run(e1, rAmfi1, 42, 0);
    invigStmt.run(e1, rAmfi1, iEmrah, 'primary');

    const e2 = Number(examStmt.run(draftId, cDevre, null, '2025-11-10', '10:30', 90, 0).lastInsertRowid);
    allocStmt.run(e2, rAmfi1, 48, 0);
    invigStmt.run(e2, rAmfi1, iMurat, 'primary');

    const e3 = Number(examStmt.run(draftId, cRuzgar, null, '2025-11-11', '09:00', 60, 0).lastInsertRowid);
    allocStmt.run(e3, rAtolye, 24, 0);
    allocStmt.run(e3, rA101, 12, 1);
    invigStmt.run(e3, rAtolye, iEmrah, 'primary');
    invigStmt.run(e3, rA101, iSelin, 'assistant');

    const e4 = Number(examStmt.run(draftId, cPlc, null, '2025-11-11', '13:30', 60, 0).lastInsertRowid);
    allocStmt.run(e4, rLab1, 30, 0);
    allocStmt.run(e4, rA102, 14, 1);
    invigStmt.run(e4, rLab1, iSelin, 'primary');
    invigStmt.run(e4, rA102, iZeynep, 'assistant');

    const e5 = Number(examStmt.run(draftId, cTeknikResim, null, '2025-11-12', '09:00', 90, 0).lastInsertRowid);
    allocStmt.run(e5, rCizim, 26, 0);
    allocStmt.run(e5, rA101, 20, 1);
    invigStmt.run(e5, rCizim, iAhmet, 'primary');

    // Keep cAlgoritma, cTdYen, cTdElk, cInkMek, cYdBlg unscheduled in the pool for exploration
    void cAlgoritma;
    void cTdYen;
    void cTdElk;
    void cInkMek;
    void cYdBlg;

    writeAuditLog(db, {
      userId: actor.id,
      userName: actor.full_name,
      action: 'DEMO_SEED',
      entityType: 'system',
      summary: 'Örnek Biga MYO verileri (4 bölüm, 6 program, 6 öğretim elemanı, 10 ders, 6 salon, 1 aktif dönem) yüklendi.',
    });
  });

  runTx();
  return { seeded: true, message: 'Örnek Biga MYO verileri başarıyla yüklendi.' };
}
