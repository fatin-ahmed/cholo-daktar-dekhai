import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 8080);
const DATA_DIR = path.join(__dirname, 'data');
const DB_PATH = path.join(DATA_DIR, 'queue-db.json');

const DEPT_ROOMS = {
  Medicine: 'Room 204',
  Cardiology: 'Room 302',
  Pediatrics: 'Room 108',
  Orthopedics: 'Room 215'
};

const DEPT_PREFIX = {
  Medicine: 'M',
  Cardiology: 'C',
  Pediatrics: 'P',
  Orthopedics: 'O'
};

const DEPT_BN = {
  Medicine: 'মেডিসিন',
  Cardiology: 'কার্ডিওলজি',
  Pediatrics: 'শিশু বিভাগ',
  Orthopedics: 'অর্থোপেডিক্স'
};

const ROOMS_BN = {
  Medicine: '২০৪',
  Cardiology: '৩০২',
  Pediatrics: '১০৮',
  Orthopedics: '২১৫'
};

const BASE_CHAMBER_START_MINUTES = 18 * 60; // 6:00 PM Dhaka time
const BATCH_SIZE = 10;

const TRAVEL_BUFFERS = {
  nearby: { key: 'nearby', label: 'Nearby', labelBn: 'কাছাকাছি', minutes: 15, turns: 3 },
  medium: { key: 'medium', label: 'Medium', labelBn: 'মাঝারি দূরত্ব', minutes: 45, turns: 8 },
  far: { key: 'far', label: 'Far', labelBn: 'দূর থেকে', minutes: 90, turns: 15 }
};

function normalizeTravelBuffer(raw) {
  const k = String(raw || 'nearby').trim().toLowerCase();
  return TRAVEL_BUFFERS[k] ? k : 'nearby';
}

function getNextDhakaDate(baseDateStr) {
  const base = baseDateStr || getDhakaDate();
  const dt = new Date(base + 'T12:00:00Z');
  dt.setUTCDate(dt.getUTCDate() + 1);
  return dt.toISOString().slice(0, 10);
}

function formatClock12(totalMinutes) {
  const norm = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h24 = Math.floor(norm / 60);
  const m = norm % 60;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

function computeBatchSlot(serialSlot, chamber) {
  const pos = Math.max(1, Number(serialSlot) || 1);
  const batchNumber = Math.floor((pos - 1) / BATCH_SIZE) + 1;
  const rangeStart = (batchNumber - 1) * BATCH_SIZE + 1;
  const rangeEnd = batchNumber * BATCH_SIZE;
  const baseStart = Number(chamber?.base_start_minutes) || BASE_CHAMBER_START_MINUTES;
  const delay = Math.max(0, Number(chamber?.delay_minutes) || 0);
  const startMin = baseStart + (batchNumber - 1) * 60 + delay;
  const endMin = startMin + 60;
  const startAmPm = startMin % 1440 >= 720 ? 'PM' : 'AM';
  const endAmPm = endMin % 1440 >= 720 ? 'PM' : 'AM';
  const windowLabel = startAmPm === endAmPm
    ? `${formatClock12(startMin).replace(/ (AM|PM)$/, '')}–${formatClock12(endMin)}`
    : `${formatClock12(startMin)}–${formatClock12(endMin)}`;
  return {
    batch_number: batchNumber,
    range_label: `Serial ${rangeStart}–${rangeEnd}`,
    time_window: windowLabel,
    label: `Batch ${batchNumber} (${windowLabel})`,
    delayed: delay > 0
  };
}

function formatDelayBn(delayMinutes) {
  const mins = Math.max(0, Number(delayMinutes) || 0);
  if (!mins) return 'সময়মতো';
  if (mins < 60) return `${toBanglaDigits(mins)} মিনিট`;
  const hrs = mins / 60;
  return Number.isInteger(hrs)
    ? `${toBanglaDigits(hrs)} ঘণ্টা`
    : `${toBanglaDigits(Math.floor(hrs))} ঘণ্টা ${toBanglaDigits(mins % 60)} মিনিট`;
}

const DEPT_SHORT_BN = {
  Medicine: 'মেডিসিন',
  Cardiology: 'কার্ডিও',
  Pediatrics: 'শিশু',
  Orthopedics: 'অর্থো'
};

function compactBatchWindow(batchSlot) {
  return String(batchSlot?.time_window || '6–7PM')
    .replace(/:00/g, '')
    .replace(/\s+(AM|PM)$/i, '$1');
}

function fitSms65(text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= 65) return clean;
  return clean.slice(0, 64).trimEnd() + '।';
}

function computeSmsCostBdt(text) {
  const SMS_RATE_BDT = 0.35;
  const len = String(text || '').length;
  const segments = len <= 70 ? 1 : Math.ceil(len / 67);
  return Math.round(segments * SMS_RATE_BDT * 100) / 100;
}

function createDefaultChambers(nowIso) {
  const iso = nowIso || new Date().toISOString();
  const out = {};
  for (const dept of Object.keys(DEPT_ROOMS)) {
    out[dept] = {
      status: 'waiting', // 'waiting' | 'live' | 'delayed'
      base_start_minutes: BASE_CHAMBER_START_MINUTES,
      delay_minutes: 0,
      delay_reason: '',
      consec_reg_served: 0,
      checkin_ping: {
        sent: false,
        sent_at: null,
        message: ''
      },
      last_broadcast_sms: '',
      updated_at: iso
    };
  }
  return out;
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.md': 'text/markdown; charset=utf-8'
};

const DEFAULT_STAFF = [
  {
    staff_id: 'CNT-102',
    password: process.env.COUNTER_DEMO_PASS || 'demo1234',
    role: 'counter',
    display_name: 'Counter Operator',
    hospital_name: 'Dhaka Medical College Hospital'
  },
  {
    staff_id: 'DOC-2041',
    password: process.env.DOCTOR_DEMO_PASS || 'demo1234',
    role: 'doctor',
    display_name: 'Dr. Farhana Rahman',
    hospital_name: 'Dhaka Medical College Hospital'
  }
];

function getDhakaDate() {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function toBanglaDigits(val) {
  const digits = '০১২৩৪৫৬৭৮৯';
  return String(val).replace(/[0-9]/g, (d) => digits[Number(d)]);
}

function normalizeMobile(raw) {
  let d = String(raw || '').replace(/[\s\-()]/g, '');
  if (d.startsWith('+880')) d = '0' + d.slice(4);
  else if (d.startsWith('880') && d.length === 13) d = '0' + d.slice(3);
  return d;
}

function createSeededDb(serviceDate) {
  const now = new Date();
  const tenMinAgo = new Date(now.getTime() - 10 * 60000).toISOString();
  const twoMinAgo = new Date(now.getTime() - 2 * 60000).toISOString();

  const tokens = [
    {
      id: 1,
      token_code: 'M-001',
      token_number: 1,
      service_date: serviceDate,
      department: 'Medicine',
      patient_name: 'Karim Mia',
      mobile: '01711000001',
      symptom: 'Fever & weakness',
      priority: false,
      travel_buffer: 'nearby',
      source: 'counter',
      status: 'waiting',
      queue_rank: 1,
      wait_minutes: 0,
      hospital_name: 'Dhaka Medical College Hospital',
      called_at: null,
      completed_at: null,
      createdAt: tenMinAgo
    },
    {
      id: 2,
      token_code: 'M-002',
      token_number: 2,
      service_date: serviceDate,
      department: 'Medicine',
      patient_name: 'Rahim Uddin',
      mobile: '01712345678',
      symptom: 'Jor ar kashi',
      priority: false,
      travel_buffer: 'medium',
      source: 'web',
      status: 'waiting',
      queue_rank: 2,
      wait_minutes: 8,
      hospital_name: 'Dhaka Medical College Hospital',
      called_at: null,
      completed_at: null,
      createdAt: tenMinAgo
    },
    {
      id: 3,
      token_code: 'M-003',
      token_number: 3,
      service_date: serviceDate,
      department: 'Medicine',
      patient_name: 'Hasina Akter',
      mobile: '01812345679',
      symptom: 'Weakness',
      priority: true,
      travel_buffer: 'nearby',
      source: 'counter',
      status: 'waiting',
      queue_rank: 3,
      wait_minutes: 0,
      hospital_name: 'Dhaka Medical College Hospital',
      called_at: null,
      completed_at: null,
      createdAt: tenMinAgo
    },
    {
      id: 4,
      token_code: 'C-001',
      token_number: 1,
      service_date: serviceDate,
      department: 'Cardiology',
      patient_name: 'Salma Begum',
      mobile: '01811000002',
      symptom: 'Blood pressure',
      priority: false,
      travel_buffer: 'nearby',
      source: 'web',
      status: 'waiting',
      queue_rank: 1,
      wait_minutes: 0,
      hospital_name: 'Dhaka Medical College Hospital',
      called_at: null,
      completed_at: null,
      createdAt: tenMinAgo
    },
    {
      id: 5,
      token_code: 'C-002',
      token_number: 2,
      service_date: serviceDate,
      department: 'Cardiology',
      patient_name: 'Rafiqul Islam',
      mobile: '01755512345',
      symptom: 'Buk byatha',
      priority: true,
      travel_buffer: 'far',
      source: 'web',
      status: 'waiting',
      queue_rank: 2,
      wait_minutes: 8,
      hospital_name: 'Dhaka Medical College Hospital',
      called_at: null,
      completed_at: null,
      createdAt: tenMinAgo
    },
    {
      id: 6,
      token_code: 'P-001',
      token_number: 1,
      service_date: serviceDate,
      department: 'Pediatrics',
      patient_name: 'Baby Ayaan',
      mobile: '01911000003',
      symptom: 'Shishu jor',
      priority: false,
      travel_buffer: 'nearby',
      source: 'web',
      status: 'waiting',
      queue_rank: 1,
      wait_minutes: 0,
      hospital_name: 'Dhaka Medical College Hospital',
      called_at: null,
      completed_at: null,
      createdAt: tenMinAgo
    },
    {
      id: 7,
      token_code: 'P-002',
      token_number: 2,
      service_date: serviceDate,
      department: 'Pediatrics',
      patient_name: 'Nusrat Jahan',
      mobile: '01612340000',
      symptom: 'Shishu jor',
      priority: false,
      travel_buffer: 'medium',
      source: 'web',
      status: 'waiting',
      queue_rank: 2,
      wait_minutes: 8,
      hospital_name: 'Dhaka Medical College Hospital',
      called_at: null,
      completed_at: null,
      createdAt: tenMinAgo
    },
    {
      id: 8,
      token_code: 'O-001',
      token_number: 1,
      service_date: serviceDate,
      department: 'Orthopedics',
      patient_name: 'Kamal Hossain',
      mobile: '01512349999',
      symptom: 'Knee pain',
      priority: false,
      travel_buffer: 'nearby',
      source: 'counter',
      status: 'waiting',
      queue_rank: 1,
      wait_minutes: 0,
      hospital_name: 'Dhaka Medical College Hospital',
      called_at: null,
      completed_at: null,
      createdAt: tenMinAgo
    }
  ];

  const smsLogs = [
    {
      id: 1,
      token_code: 'M-001',
      mobile: '01711000001',
      message: 'চলো ডাক্তার: M-001 (মেডিসিন রুম ২০৪), আগে ০ জন, অপেক্ষা ০ মি।',
      department: 'Medicine',
      service_date: serviceDate,
      delivery_status: 'preview_only',
      cost_bdt: 0.35,
      createdAt: tenMinAgo
    },
    {
      id: 2,
      token_code: 'M-002',
      mobile: '01712345678',
      message: 'চলো ডাক্তার: M-002 (মেডিসিন রুম ২০৪), আগে ১ জন, অপেক্ষা ৮ মি।',
      department: 'Medicine',
      service_date: serviceDate,
      delivery_status: 'preview_only',
      cost_bdt: 0.35,
      createdAt: tenMinAgo
    }
  ];

  return {
    nextTokenId: 9,
    nextSmsId: 3,
    staff: DEFAULT_STAFF,
    chambers: createDefaultChambers(now.toISOString()),
    tokens,
    smsLogs
  };
}

function ensureDbShapes(targetDb) {
  if (!targetDb.chambers || typeof targetDb.chambers !== 'object') {
    targetDb.chambers = createDefaultChambers();
  }
  const defaults = createDefaultChambers();
  for (const dept of Object.keys(DEPT_ROOMS)) {
    if (!targetDb.chambers[dept]) targetDb.chambers[dept] = defaults[dept];
    if (typeof targetDb.chambers[dept].consec_reg_served !== 'number') {
      targetDb.chambers[dept].consec_reg_served = 0;
    }
    if (!targetDb.chambers[dept].checkin_ping) {
      targetDb.chambers[dept].checkin_ping = { sent: false, sent_at: null, message: '' };
    }
  }
  return targetDb;
}

function loadDb() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const today = getDhakaDate();

  if (!fs.existsSync(DB_PATH)) {
    const seeded = createSeededDb(today);
    saveDb(seeded);
    return seeded;
  }

  try {
    const parsed = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
    if (!parsed || !Array.isArray(parsed.tokens) || !Array.isArray(parsed.smsLogs)) {
      const seeded = createSeededDb(today);
      saveDb(seeded);
      return seeded;
    }
    if (!Array.isArray(parsed.staff) || parsed.staff.length === 0) {
      parsed.staff = DEFAULT_STAFF;
    }
    ensureDbShapes(parsed);
    if (!parsed.tokens.some((t) => t.service_date === today)) {
      const seededToday = createSeededDb(today);
      let nextId = parsed.nextTokenId || parsed.tokens.length + 1;
      for (const row of seededToday.tokens) {
        parsed.tokens.push({ ...row, id: nextId++ });
      }
      parsed.nextTokenId = nextId;
      let nextSms = parsed.nextSmsId || parsed.smsLogs.length + 1;
      for (const log of seededToday.smsLogs) {
        parsed.smsLogs.push({ ...log, id: nextSms++ });
      }
      parsed.nextSmsId = nextSms;
      parsed.chambers = seededToday.chambers;
      saveDb(parsed);
    }
    return parsed;
  } catch {
    const seeded = createSeededDb(today);
    saveDb(seeded);
    return seeded;
  }
}

function saveDb(db) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpPath = DB_PATH + '.tmp';
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

const db = loadDb();
const chatSessions = new Map();

function getChamber(department) {
  ensureDbShapes(db);
  const dept = DEPT_ROOMS[department] ? department : 'Medicine';
  return db.chambers[dept];
}

function buildOrderedWaiting(waitingRows, consecRegServed = 0) {
  const rankSort = (a, b) => (Number(a.queue_rank) || 0) - (Number(b.queue_rank) || 0) || (Number(a.id) || 0) - (Number(b.id) || 0);
  const nextDay = waitingRows.filter((r) => Boolean(r.next_day_priority)).sort(rankSort);
  const reg = waitingRows.filter((r) => !Boolean(r.next_day_priority) && !Boolean(r.priority)).sort(rankSort);
  const prio = waitingRows.filter((r) => !Boolean(r.next_day_priority) && Boolean(r.priority)).sort(rankSort);

  const ordered = [...nextDay];
  let regStreak = Math.max(0, Number(consecRegServed) || 0);
  let ri = 0;
  let pi = 0;

  while (ri < reg.length || pi < prio.length) {
    if (ri < reg.length && (regStreak < 3 || pi >= prio.length)) {
      ordered.push(reg[ri++]);
      regStreak++;
    } else if (pi < prio.length) {
      ordered.push(prio[pi++]);
      regStreak = 0;
    }
  }
  return ordered;
}

function appendSmsLog({ tokenCode, mobile, message, department, deliveryStatus = 'logged_local', serviceDate }) {
  const nowIso = new Date().toISOString();
  const safeMsg = fitSms65(message);
  const cost = computeSmsCostBdt(safeMsg);
  db.smsLogs.unshift({
    id: db.nextSmsId++,
    token_code: tokenCode,
    mobile,
    message: safeMsg,
    department,
    service_date: serviceDate || getDhakaDate(),
    delivery_status: deliveryStatus,
    cost_bdt: cost,
    createdAt: nowIso
  });
  return cost;
}

function buildPatientSmsSet({ tokenCode, department, ahead, waitMin, shiftedWaitMin, batchSlot, travelBuffer, chamber }) {
  const buf = TRAVEL_BUFFERS[normalizeTravelBuffer(travelBuffer)];
  const deptShort = DEPT_SHORT_BN[department] || department;
  const roomBn = ROOMS_BN[department] || '';
  const win = compactBatchWindow(batchSlot);
  const delayMin = Math.max(0, Number(chamber?.delay_minutes) || 0);
  const leaveTrigger = Math.max(0, ahead - buf.turns);

  const stage1 = ahead <= buf.turns
    ? fitSms65(`Stage 1: ${tokenCode} রুম ${roomBn} (${win}), এখনই বাসা থেকে বের হন!`)
    : fitSms65(`Stage 1: ${tokenCode} রুম ${roomBn}, ${toBanglaDigits(leaveTrigger)} জন পর ${toBanglaDigits(buf.minutes)}মি আগে বের হন।`);

  const stage2 = ahead <= 3
    ? fitSms65(`Stage 2: ${tokenCode} রুম ${roomBn} — আর ${toBanglaDigits(ahead)} জন, চেম্বারে আসুন!`)
    : fitSms65(`Stage 2: ${tokenCode} রুম ${roomBn} — আগে ৩ জন থাকলে চেম্বারে আসুন।`);

  let checkinPreview;
  if (ahead <= buf.turns) {
    checkinPreview = fitSms65(`চলো ডাক্তার: ${tokenCode} (${deptShort} ${roomBn}), আগে ${toBanglaDigits(ahead)} জন, এখনই বের হন।`);
  } else if (buf.key !== 'nearby') {
    checkinPreview = stage1;
  } else {
    const delaySuffix = delayMin > 0 ? ` (${formatDelayBn(delayMin)} দেরি)` : '';
    checkinPreview = fitSms65(`চলো ডাক্তার: ${tokenCode} (${deptShort} ${roomBn}, ${win})${delaySuffix}, ~${toBanglaDigits(shiftedWaitMin)}মি।`);
  }

  return {
    sms_stage_1: stage1,
    sms_stage_2: stage2,
    sms_preview: checkinPreview,
    wait_minutes: waitMin,
    shifted_eta_minutes: shiftedWaitMin
  };
}

function buildDelayBroadcastSms(department, chamber) {
  const deptShort = DEPT_SHORT_BN[department] || department;
  const roomBn = ROOMS_BN[department] || '';
  const delayMin = Math.max(0, Number(chamber?.delay_minutes) || 0);
  if (!delayMin) {
    return fitSms65(`চলো ডাক্তার: ${deptShort} রুম ${roomBn} এখন নির্ধারিত সময়ে চলছে।`);
  }
  const win = compactBatchWindow(computeBatchSlot(1, chamber));
  return fitSms65(`দেরি এলার্ট: ${deptShort} রুম ${roomBn} ${formatDelayBn(delayMin)} দেরি, নতুন ব্যাচ ${win}।`);
}

function computeAvgConsult(rows) {
  const durations = rows
    .filter((r) => r.status === 'done' && r.called_at && r.completed_at)
    .map((r) => (new Date(r.completed_at).getTime() - new Date(r.called_at).getTime()) / 60000)
    .filter((m) => m > 0 && m < 120);
  const avg = durations.length
    ? durations.reduce((a, b) => a + b, 0) / durations.length
    : 8;
  return Math.min(30, Math.max(3, avg));
}

function getDeptRowsToday(department) {
  const today = getDhakaDate();
  return db.tokens.filter((r) => r.service_date === today && r.department === department);
}

function handleIssueToken(req) {
  const dept = DEPT_ROOMS[req.department] ? req.department : 'Medicine';
  const patientName = String(req.patient_name || '').trim();
  const mobile = normalizeMobile(req.mobile);

  if (!patientName || !mobile) {
    return {
      statusCode: 400,
      body: { ok: false, error: 'Patient name and mobile number are required' }
    };
  }

  const today = getDhakaDate();
  const chamber = getChamber(dept);
  const rows = getDeptRowsToday(dept);
  const maxNo = rows.reduce((m, r) => Math.max(m, Number(r.token_number) || 0), 0);
  const n = maxNo + 1;
  const code = (DEPT_PREFIX[dept] || 'G') + '-' + String(n).padStart(3, '0');
  const priority = req.priority === true || req.priority === 'true' || req.priority === 'high';
  const travelBuffer = normalizeTravelBuffer(req.travel_buffer);
  const nowIso = new Date().toISOString();

  const newRow = {
    id: db.nextTokenId++,
    token_code: code,
    token_number: n,
    service_date: today,
    department: dept,
    patient_name: patientName,
    mobile,
    symptom: String(req.symptom || '').trim(),
    priority,
    travel_buffer: travelBuffer,
    source: String(req.source || 'web'),
    status: 'waiting',
    queue_rank: n,
    wait_minutes: 0,
    hospital_name: String(req.hospital_name || ''),
    called_at: null,
    completed_at: null,
    createdAt: nowIso
  };
  db.tokens.push(newRow);

  const deptRowsAfter = getDeptRowsToday(dept);
  const doneCount = deptRowsAfter.filter((r) => r.status === 'done').length;
  const serving = deptRowsAfter.some((r) => r.status === 'serving') ? 1 : 0;
  const ordered = buildOrderedWaiting(
    deptRowsAfter.filter((r) => r.status === 'waiting'),
    chamber.consec_reg_served
  );
  const idx = ordered.findIndex((r) => r.token_code === code);
  const ahead = Math.max(0, idx) + serving;
  const avg = computeAvgConsult(deptRowsAfter);
  const wait = Math.round(ahead * avg);
  const delayMin = Math.max(0, Number(chamber.delay_minutes) || 0);
  const shiftedWait = wait + delayMin;
  newRow.wait_minutes = wait;

  const serialSlot = doneCount + ahead + 1;
  const batchSlot = computeBatchSlot(serialSlot, chamber);
  const smsSet = buildPatientSmsSet({
    patientName,
    tokenCode: code,
    department: dept,
    ahead,
    waitMin: wait,
    shiftedWaitMin: shiftedWait,
    batchSlot,
    travelBuffer,
    chamber
  });

  appendSmsLog({
    tokenCode: code,
    mobile,
    message: smsSet.sms_preview,
    department: dept,
    deliveryStatus: 'logged_local',
    serviceDate: today
  });

  saveDb(db);

  return {
    statusCode: 200,
    body: {
      ok: true,
      token_code: code,
      department: dept,
      travel_buffer: travelBuffer,
      people_ahead: ahead,
      wait_minutes: wait,
      shifted_eta_minutes: shiftedWait,
      avg_consult_minutes: Math.round(avg),
      batch_slot: batchSlot,
      sms_stage_1: smsSet.sms_stage_1,
      sms_stage_2: smsSet.sms_stage_2,
      sms_preview: smsSet.sms_preview,
      sms_status: 'logged_local',
      chamber
    }
  };
}

function handleLogin(req) {
  const staffId = String(req.staff_id || '').trim();
  const password = String(req.password || '');
  const role = String(req.role || '').trim();
  const staff = db.staff.find(
    (s) => s.staff_id === staffId && s.password === password && s.role === role
  );
  if (!staff) {
    return {
      statusCode: 401,
      body: { ok: false, error: 'Wrong Staff ID or password' }
    };
  }
  return {
    statusCode: 200,
    body: {
      ok: true,
      staff_id: staff.staff_id,
      role: staff.role,
      display_name: staff.display_name,
      hospital_name: String(req.hospital_name || '').trim() || staff.hospital_name
    }
  };
}

function handleQueue(req) {
  const dept = DEPT_ROOMS[req.department] ? req.department : 'Medicine';
  const chamber = getChamber(dept);
  const rows = getDeptRowsToday(dept);
  const avg = computeAvgConsult(rows);
  const current = rows.find((r) => r.status === 'serving') || null;
  const doneCount = rows.filter((r) => r.status === 'done').length;
  const offset = current ? 1 : 0;
  const delayMin = Math.max(0, Number(chamber.delay_minutes) || 0);

  const orderedWaiting = buildOrderedWaiting(
    rows.filter((r) => r.status === 'waiting'),
    chamber.consec_reg_served
  );

  const waiting = orderedWaiting.map((r, i) => {
    const ahead = i + offset;
    const queueWait = Math.round(ahead * avg);
    const shiftedEta = queueWait + delayMin;
    const travelBuffer = normalizeTravelBuffer(r.travel_buffer);
    const batchSlot = computeBatchSlot(doneCount + ahead + 1, chamber);
    const smsSet = buildPatientSmsSet({
      patientName: r.patient_name,
      tokenCode: r.token_code,
      department: dept,
      ahead,
      waitMin: queueWait,
      shiftedWaitMin: shiftedEta,
      batchSlot,
      travelBuffer,
      chamber
    });
    return {
      position: i + 1,
      ahead_count: ahead,
      token_code: r.token_code,
      patient_name: r.patient_name,
      mobile: r.mobile,
      symptom: r.symptom,
      priority: Boolean(r.priority),
      travel_buffer: travelBuffer,
      source: r.source,
      est_wait_minutes: queueWait,
      shifted_eta_minutes: shiftedEta,
      batch_slot: batchSlot,
      sms_stage_1: smsSet.sms_stage_1,
      sms_stage_2: smsSet.sms_stage_2,
      sms_preview: smsSet.sms_preview
    };
  });

  const nowBatchSlot = current ? computeBatchSlot(doneCount + 1, chamber) : computeBatchSlot(1, chamber);

  return {
    statusCode: 200,
    body: {
      ok: true,
      department: dept,
      chamber,
      countdown_paused: chamber.status !== 'live',
      now_serving: current
        ? {
            token_code: current.token_code,
            patient_name: current.patient_name,
            mobile: current.mobile,
            symptom: current.symptom,
            priority: Boolean(current.priority),
            travel_buffer: normalizeTravelBuffer(current.travel_buffer),
            batch_slot: nowBatchSlot
          }
        : null,
      waiting_count: waiting.length,
      done_count: doneCount,
      avg_consult_minutes: Math.round(avg),
      next_day_eligible: delayMin >= 120,
      queue: waiting
    }
  };
}

function handleDoctorAction(req) {
  const dept = DEPT_ROOMS[req.department] ? req.department : 'Medicine';
  const chamber = getChamber(dept);
  const rows = getDeptRowsToday(dept);
  const nowIso = new Date().toISOString();

  if (req.action === 'doctor_chamber_status') {
    const requested = String(req.status || 'waiting').trim().toLowerCase();
    const valid = ['waiting', 'live', 'delayed'].includes(requested) ? requested : 'waiting';
    chamber.status = valid;
    if (valid === 'delayed' && (Number(chamber.delay_minutes) || 0) === 0) {
      chamber.delay_minutes = Math.max(0, Number(req.delay_minutes) || 30);
    }
    if (req.delay_reason !== undefined) {
      chamber.delay_reason = String(req.delay_reason || '').trim();
    }
    chamber.updated_at = nowIso;
    saveDb(db);
    return {
      statusCode: 200,
      body: { ok: true, action: req.action, department: dept, chamber }
    };
  }

  if (req.action === 'doctor_checkin_ping') {
    const deptShort = DEPT_SHORT_BN[dept] || dept;
    const roomBn = ROOMS_BN[dept] || '';
    const win1 = compactBatchWindow(computeBatchSlot(1, chamber));
    const msg = fitSms65(`৪৫মি চেক-ইন পিং: ${deptShort} রুম ${roomBn}, ১ম ব্যাচ ${win1}।`);
    chamber.checkin_ping = { sent: true, sent_at: nowIso, message: msg };
    chamber.updated_at = nowIso;
    appendSmsLog({
      tokenCode: (DEPT_PREFIX[dept] || 'G') + '-PING',
      mobile: 'ALL-WAITING',
      message: msg,
      department: dept,
      deliveryStatus: 'broadcast_ping'
    });
    saveDb(db);
    return {
      statusCode: 200,
      body: { ok: true, action: req.action, department: dept, ping_message: msg, chamber }
    };
  }

  if (req.action === 'doctor_delay_broadcast') {
    const delayMins = Math.max(0, Math.min(360, Number(req.delay_minutes) || 0));
    const reason = delayMins > 0 ? String(req.delay_reason || '').trim() : '';
    chamber.delay_minutes = delayMins;
    chamber.delay_reason = reason;
    chamber.status = delayMins > 0 ? 'delayed' : 'waiting';
    const broadcastMsg = buildDelayBroadcastSms(dept, chamber);
    chamber.last_broadcast_sms = delayMins > 0 ? broadcastMsg : '';
    chamber.updated_at = nowIso;

    if (delayMins > 0) {
      const waitingTargets = rows.filter((r) => r.status === 'waiting');
      appendSmsLog({
        tokenCode: `${DEPT_PREFIX[dept] || 'G'}-DLY(${waitingTargets.length})`,
        mobile: waitingTargets.length ? `${waitingTargets.length} waiting patients` : 'ALL-WAITING',
        message: broadcastMsg,
        department: dept,
        deliveryStatus: 'delay_broadcast'
      });
    }
    saveDb(db);
    return {
      statusCode: 200,
      body: {
        ok: true,
        action: req.action,
        department: dept,
        broadcast_sms: broadcastMsg,
        notified_count: rows.filter((r) => r.status === 'waiting').length,
        chamber
      }
    };
  }

  const current = rows.find((r) => r.status === 'serving') || null;
  const orderedWaiting = buildOrderedWaiting(
    rows.filter((r) => r.status === 'waiting'),
    chamber.consec_reg_served
  );

  let completed = null;
  let snoozed = null;
  const next = orderedWaiting[0] || null;

  if (current) {
    if (req.action === 'doctor_snooze') {
      const remReg = rows
        .filter((r) => r.status === 'waiting' && !r.priority && !r.next_day_priority && (!next || r.token_code !== next.token_code))
        .sort((a, b) => (Number(a.queue_rank) || 0) - (Number(b.queue_rank) || 0) || (Number(a.id) || 0) - (Number(b.id) || 0));
      const target = remReg[2] || remReg[remReg.length - 1] || null;
      const afterTarget = remReg[3] || null;
      const newRank = target
        ? afterTarget && Number(afterTarget.queue_rank) > Number(target.queue_rank)
          ? (Number(target.queue_rank) + Number(afterTarget.queue_rank)) / 2
          : Number(target.queue_rank) + 0.5
        : Number(next?.queue_rank || current.queue_rank || 1) + 0.5;
      current.status = 'waiting';
      current.queue_rank = newRank;
      current.priority = false;
      current.next_day_priority = false;
      current.called_at = null;
      current.completed_at = null;
      snoozed = current.token_code;
    } else {
      current.status = 'done';
      current.called_at = current.called_at || nowIso;
      current.completed_at = nowIso;
      completed = current.token_code;
    }
  }

  if (req.action === 'doctor_next') {
    chamber.status = 'live';
    chamber.updated_at = nowIso;
  }

  if (next) {
    next.status = 'serving';
    next.called_at = nowIso;
    next.completed_at = null;
    if (!next.next_day_priority) {
      if (!next.priority) {
        chamber.consec_reg_served = Math.min(3, (Number(chamber.consec_reg_served) || 0) + 1);
      } else {
        chamber.consec_reg_served = 0;
      }
    }
  }

  const autoSmsTriggered = [];
  if (req.action === 'doctor_next') {
    const updatedRows = getDeptRowsToday(dept);
    const doneNow = updatedRows.filter((r) => r.status === 'done').length;
    const avgNow = computeAvgConsult(updatedRows);
    const delayMin = Math.max(0, Number(chamber.delay_minutes) || 0);
    const postOrdered = buildOrderedWaiting(
      updatedRows.filter((r) => r.status === 'waiting'),
      chamber.consec_reg_served
    );
    postOrdered.forEach((tok, i) => {
      const aheadCount = i + (next ? 1 : 0);
      const bufKey = normalizeTravelBuffer(tok.travel_buffer);
      const buf = TRAVEL_BUFFERS[bufKey];
      const queueWait = Math.round(aheadCount * avgNow);
      const shiftedWait = queueWait + delayMin;
      const batchSlot = computeBatchSlot(doneNow + aheadCount + 1, chamber);
      const smsSet = buildPatientSmsSet({
        patientName: tok.patient_name,
        tokenCode: tok.token_code,
        department: dept,
        ahead: aheadCount,
        waitMin: queueWait,
        shiftedWaitMin: shiftedWait,
        batchSlot,
        travelBuffer: bufKey,
        chamber
      });
      if ((bufKey === 'medium' || bufKey === 'far') && aheadCount === buf.turns && !tok.stage1_sms_sent) {
        tok.stage1_sms_sent = true;
        appendSmsLog({
          tokenCode: tok.token_code,
          mobile: tok.mobile,
          message: smsSet.sms_stage_1,
          department: dept,
          deliveryStatus: 'auto_stage1_sms'
        });
        autoSmsTriggered.push({ token_code: tok.token_code, stage: 'stage1', ahead_count: aheadCount });
      }
      if (aheadCount === 3 && !tok.stage2_sms_sent) {
        tok.stage2_sms_sent = true;
        appendSmsLog({
          tokenCode: tok.token_code,
          mobile: tok.mobile,
          message: smsSet.sms_stage_2,
          department: dept,
          deliveryStatus: 'auto_stage2_sms'
        });
        autoSmsTriggered.push({ token_code: tok.token_code, stage: 'stage2', ahead_count: aheadCount });
      }
    });
  }

  saveDb(db);

  const announcement = next
    ? 'টোকেন নম্বর ' +
      toBanglaDigits(next.token_code) +
      ', ' +
      next.patient_name +
      ', অনুগ্রহ করে ' +
      (DEPT_BN[dept] || dept) +
      ' রুম ' +
      (ROOMS_BN[dept] || '') +
      '-এ আসুন।'
    : 'এই মুহূর্তে আর কোনো রোগী অপেক্ষায় নেই।';

  return {
    statusCode: 200,
    body: {
      ok: true,
      action: req.action,
      completed,
      snoozed,
      chamber,
      auto_sms_triggered: autoSmsTriggered,
      now_serving: next
        ? {
            token_code: next.token_code,
            patient_name: next.patient_name,
            mobile: next.mobile,
            symptom: next.symptom,
            priority: Boolean(next.priority)
          }
        : null,
      announcement_bn: announcement,
      waiting_left: Math.max(0, orderedWaiting.length - (next ? 1 : 0)) + (snoozed ? 1 : 0)
    }
  };
}

function handlePatientSnooze(req) {
  const dept = DEPT_ROOMS[req.department] ? req.department : 'Medicine';
  const tokenCode = String(req.token_code || '').trim().toUpperCase();
  const spots = Math.min(5, Math.max(3, Number(req.spots) || 3));
  const chamber = getChamber(dept);
  const rows = getDeptRowsToday(dept);
  const ordered = buildOrderedWaiting(
    rows.filter((r) => r.status === 'waiting'),
    chamber.consec_reg_served
  );
  const curIdx = ordered.findIndex((r) => String(r.token_code).toUpperCase() === tokenCode);
  if (curIdx < 0) {
    return { statusCode: 400, body: { ok: false, error: 'Waiting token not found in ' + dept } };
  }
  const targetToken = ordered[curIdx];
  const remaining = ordered.filter((_, i) => i !== curIdx);
  if (remaining.length > 0) {
    const destAfterIdx = Math.min(remaining.length - 1, curIdx + spots - 1);
    const afterItem = remaining[destAfterIdx];
    const nextItem = remaining[destAfterIdx + 1] || null;
    const baseRank = Number(afterItem.queue_rank) || destAfterIdx + 1;
    const nextRank = nextItem && Number(nextItem.queue_rank) > baseRank
      ? (baseRank + Number(nextItem.queue_rank)) / 2
      : baseRank + 0.5;
    targetToken.priority = false;
    targetToken.next_day_priority = false;
    targetToken.queue_rank = Math.max(baseRank + 0.05, nextRank);
  }
  targetToken.traffic_snoozed = (Number(targetToken.traffic_snoozed) || 0) + spots;

  const updatedOrdered = buildOrderedWaiting(
    rows.filter((r) => r.status === 'waiting'),
    chamber.consec_reg_served
  );
  const newIdx = updatedOrdered.findIndex((r) => r.token_code === targetToken.token_code);
  const serving = rows.some((r) => r.status === 'serving') ? 1 : 0;
  const ahead = Math.max(0, newIdx) + serving;
  const avg = computeAvgConsult(rows);
  const shiftedWait = Math.round(ahead * avg) + (Number(chamber.delay_minutes) || 0);
  const doneCount = rows.filter((r) => r.status === 'done').length;
  const batchSlot = computeBatchSlot(doneCount + ahead + 1, chamber);
  const roomBn = ROOMS_BN[dept] || '';
  const win = compactBatchWindow(batchSlot);
  const smsMsg = fitSms65(`স্নুজ +${toBanglaDigits(spots)}: ${targetToken.token_code} (${roomBn}), ${win}, আগে ${toBanglaDigits(ahead)} জন।`);

  appendSmsLog({
    tokenCode: targetToken.token_code,
    mobile: targetToken.mobile,
    message: smsMsg,
    department: dept,
    deliveryStatus: 'traffic_snooze_sms'
  });
  saveDb(db);

  return {
    statusCode: 200,
    body: {
      ok: true,
      token_code: targetToken.token_code,
      department: dept,
      snoozed_spots: spots,
      people_ahead: ahead,
      shifted_eta_minutes: shiftedWait,
      batch_slot: batchSlot,
      sms_preview: smsMsg
    }
  };
}

function handleMissedCallStatus(req) {
  const mobile = normalizeMobile(req.mobile);
  if (!/^01\d{9}$/.test(mobile)) {
    return { statusCode: 400, body: { ok: false, error: 'Valid 11-digit mobile number required for missed call status' } };
  }
  const matches = lookupTokensByMobile(mobile);
  if (!matches.length) {
    const today = getDhakaDate();
    const tomorrow = getNextDhakaDate(today);
    const shiftedNextDay = db.tokens.find(
      (r) => r.service_date === tomorrow && normalizeMobile(r.mobile) === mobile && r.next_day_priority
    );
    if (shiftedNextDay) {
      const msg = fitSms65(`মিসড কল: ${shiftedNextDay.token_code} কাল ${tomorrow.slice(5)} Priority #1, ৬-৭PM।`);
      appendSmsLog({
        tokenCode: shiftedNextDay.token_code,
        mobile,
        message: msg,
        department: shiftedNextDay.department,
        deliveryStatus: 'missed_call_sms'
      });
      saveDb(db);
      return { statusCode: 200, body: { ok: true, sms_preview: msg, token: shiftedNextDay } };
    }
    const emptyMsg = fitSms65(`মিসড কল: আজ (${mobile}) কোনো সক্রিয় সিরিয়াল নেই।`);
    return { statusCode: 200, body: { ok: true, found: false, sms_preview: emptyMsg } };
  }

  const latest = matches[matches.length - 1];
  const win = compactBatchWindow(latest.batch_slot);
  const delayTag = latest.delay_minutes > 0 ? ` দেরি` : '';
  const smsMsg = latest.status === 'serving'
    ? fitSms65(`মিসড কল: ${latest.token_code} (${latest.room_bn}) — এখনই আপনার পালা, রুমে যান!`)
    : fitSms65(`মিসড কল: ${latest.token_code} (${latest.room_bn})${delayTag}, ${win}, আগে ${toBanglaDigits(latest.people_ahead)} জন।`);

  appendSmsLog({
    tokenCode: latest.token_code,
    mobile,
    message: smsMsg,
    department: latest.department,
    deliveryStatus: 'missed_call_sms'
  });
  saveDb(db);

  return {
    statusCode: 200,
    body: {
      ok: true,
      found: true,
      token: latest,
      sms_preview: smsMsg
    }
  };
}

function handleShiftNextDay(req) {
  const dept = DEPT_ROOMS[req.department] ? req.department : 'Medicine';
  const chamber = getChamber(dept);
  if ((Number(chamber.delay_minutes) || 0) < 120) {
    return {
      statusCode: 400,
      body: { ok: false, error: 'Next-Day Priority #1 shift unlocks automatically when chamber delay reaches 2 hours or more.' }
    };
  }
  const today = getDhakaDate();
  const tomorrow = getNextDhakaDate(today);
  const tokenCode = String(req.token_code || '').trim().toUpperCase();
  const mobile = normalizeMobile(req.mobile);
  const sourceRow = db.tokens.find(
    (r) =>
      r.service_date === today &&
      r.status === 'waiting' &&
      (tokenCode ? String(r.token_code).toUpperCase() === tokenCode : normalizeMobile(r.mobile) === mobile)
  );
  if (!sourceRow) {
    return { statusCode: 404, body: { ok: false, error: 'Active waiting token not found to shift.' } };
  }

  sourceRow.status = 'shifted';
  sourceRow.shifted_to_date = tomorrow;

  const tomorrowDeptRows = db.tokens.filter((r) => r.service_date === tomorrow && r.department === sourceRow.department);
  const nextNo = tomorrowDeptRows.reduce((m, r) => Math.max(m, Number(r.token_number) || 0), 0) + 1;
  const newCode = (DEPT_PREFIX[sourceRow.department] || 'G') + '-' + String(nextNo).padStart(3, '0');
  const nextRank = Number((0.01 * (tomorrowDeptRows.length + 1)).toFixed(2));
  const nowIso = new Date().toISOString();

  db.tokens.push({
    id: db.nextTokenId++,
    token_code: newCode,
    token_number: nextNo,
    service_date: tomorrow,
    department: sourceRow.department,
    patient_name: sourceRow.patient_name,
    mobile: sourceRow.mobile,
    symptom: sourceRow.symptom,
    priority: true,
    next_day_priority: true,
    fee_bdt: 0,
    shifted_from: sourceRow.token_code,
    travel_buffer: normalizeTravelBuffer(sourceRow.travel_buffer),
    source: sourceRow.source,
    status: 'waiting',
    queue_rank: nextRank,
    wait_minutes: 0,
    hospital_name: sourceRow.hospital_name || '',
    called_at: null,
    completed_at: null,
    createdAt: nowIso
  });

  const roomBn = ROOMS_BN[sourceRow.department] || '';
  const smsMsg = fitSms65(`Next-Day Priority #1: ${newCode} (${roomBn}) কাল ${tomorrow.slice(5)}, ৬-৭PM (ফি ০টাকা)।`);

  appendSmsLog({
    tokenCode: newCode,
    mobile: sourceRow.mobile,
    message: smsMsg,
    department: sourceRow.department,
    deliveryStatus: 'next_day_priority'
  });
  saveDb(db);

  return {
    statusCode: 200,
    body: {
      ok: true,
      shifted_from: sourceRow.token_code,
      new_token_code: newCode,
      service_date: tomorrow,
      department: sourceRow.department,
      batch_window: '6:00–7:00 PM',
      fee_bdt: 0,
      sms_preview: smsMsg
    }
  };
}

function handleDashboard() {
  const today = getDhakaDate();
  const tokens = db.tokens.filter((r) => r.service_date === today && r.token_code);
  const sms = db.smsLogs.filter((r) => r.service_date === today && r.token_code);

  const total = tokens.length;
  const online = tokens.filter((r) => r.source === 'web' || r.source === 'qr').length;
  const qrReduction = total ? Math.round((online / total) * 100) : 0;
  const smsCost = Math.round(sms.reduce((a, r) => a + (Number(r.cost_bdt) || 0), 0) * 100) / 100;

  const byDept = {};
  for (const d of Object.keys(DEPT_ROOMS)) byDept[d] = 0;
  for (const r of tokens) {
    byDept[r.department] = (byDept[r.department] || 0) + 1;
  }

  const audit = sms.slice(0, 50).map((r) => ({
    time: r.createdAt,
    token_code: r.token_code,
    mobile: r.mobile,
    department: r.department,
    message: r.message,
    status: r.delivery_status,
    cost_bdt: r.cost_bdt
  }));

  return {
    statusCode: 200,
    body: {
      ok: true,
      total_tokens: total,
      waiting: tokens.filter((r) => r.status === 'waiting').length,
      served: tokens.filter((r) => r.status === 'done').length,
      qr_reduction_pct: qrReduction,
      sms_cost_bdt: smsCost,
      clinic_gross_margin: '2,000 BDT (66.7%)',
      b2b2g_margin: null,
      tokens_by_department: byDept,
      sms_audit_log: audit
    }
  };
}

function lookupTokensByMobile(mobile) {
  const norm = normalizeMobile(mobile);
  const today = getDhakaDate();
  const todayTokens = db.tokens.filter((r) => r.service_date === today && r.status !== 'shifted' && normalizeMobile(r.mobile) === norm);

  return todayTokens.map((tok) => {
    const chamber = getChamber(tok.department);
    const deptRows = getDeptRowsToday(tok.department);
    const avg = computeAvgConsult(deptRows);
    const current = deptRows.find((r) => r.status === 'serving') || null;
    const waiting = buildOrderedWaiting(
      deptRows.filter((r) => r.status === 'waiting'),
      chamber.consec_reg_served
    );
    const doneCount = deptRows.filter((r) => r.status === 'done').length;

    let peopleAhead = 0;
    let waitMinutes = 0;
    const delayMinutes = Math.max(0, Number(chamber.delay_minutes) || 0);
    if (tok.status === 'waiting') {
      const idx = waiting.findIndex((w) => w.token_code === tok.token_code);
      peopleAhead = Math.max(0, idx) + (current ? 1 : 0);
      waitMinutes = Math.round(peopleAhead * avg);
    }
    const shiftedEta = tok.status === 'waiting' ? (waitMinutes + delayMinutes) : 0;
    const batchSlot = computeBatchSlot(doneCount + peopleAhead + 1, chamber);

    return {
      token_code: tok.token_code,
      patient_name: tok.patient_name,
      department: tok.department,
      department_bn: DEPT_BN[tok.department] || tok.department,
      room: DEPT_ROOMS[tok.department] || 'OPD',
      room_bn: ROOMS_BN[tok.department] || '',
      status: tok.status,
      priority: Boolean(tok.priority),
      travel_buffer: normalizeTravelBuffer(tok.travel_buffer),
      people_ahead: peopleAhead,
      wait_minutes: waitMinutes,
      delay_minutes: delayMinutes,
      shifted_eta_minutes: shiftedEta,
      chamber_status: chamber.status,
      batch_slot: batchSlot
    };
  });
}

function lookupTokenByCode(code) {
  const target = String(code || '').trim().toUpperCase();
  const today = getDhakaDate();
  const found = db.tokens.find((r) => r.service_date === today && String(r.token_code).toUpperCase() === target);
  if (!found) return null;
  const list = lookupTokensByMobile(found.mobile);
  return list.find((x) => x.token_code.toUpperCase() === target) || null;
}

function detectLanguage(text) {
  if (/[\u0980-\u09FF]/.test(text)) return 'bn';
  const banglishRe = /\b(ami|amar|amader|apni|apnar|tumi|ki|kemon|achen|aso|koto|kon|kothay|kokhon|daktar|serial|token|jor|kashi|byatha|betha|buk|shash|shishu|baccha|hath|pa|komor|dhonnobad|salam|assalamu|alaikum|valobashi|bhalo|lage|lagbe|korbo|jabo|parbo|ache|nai|hobe|na|ha|ji|bhai|apu|sir)\b/i;
  if (banglishRe.test(text)) return 'bn';
  return 'en';
}

function formatTokenSummaryBn(item) {
  const statusMap = {
    waiting: 'অপেক্ষমাণ (Waiting)',
    serving: 'এখন ডাক্তার দেখছেন (Serving Now!)',
    done: 'সম্পন্ন হয়েছে (Completed)'
  };
  const st = statusMap[item.status] || item.status;
  if (item.status === 'serving') {
    return `টোকেন ${item.token_code} (${item.department_bn}, রুম ${item.room_bn}): ${st} — অনুগ্রহ করে এখনই ডাক্তারের রুমে প্রবেশ করুন।`;
  }
  if (item.status === 'done') {
    return `টোকেন ${item.token_code} (${item.department_bn}): ${st}।`;
  }
  const delaySuffix = item.delay_minutes > 0 ? ` (চেম্বার ${formatDelayBn(item.delay_minutes)} দেরি, ব্যাচ ${item.batch_slot?.time_window || ''})` : ` (ব্যাচ ${item.batch_slot?.time_window || ''})`;
  return `টোকেন ${item.token_code} (${item.department_bn}, রুম ${item.room_bn}): ${st}${delaySuffix}। আপনার আগে ${toBanglaDigits(item.people_ahead)} জন আছেন, আনুমানিক অপেক্ষা প্রায় ${toBanglaDigits(item.shifted_eta_minutes)} মিনিট।`;
}

function formatTokenSummaryEn(item) {
  if (item.status === 'serving') {
    return `Token ${item.token_code} (${item.department}, ${item.room}): Currently serving! Please enter the doctor's room now.`;
  }
  if (item.status === 'done') {
    return `Token ${item.token_code} (${item.department}): Completed.`;
  }
  const delaySuffix = item.delay_minutes > 0 ? ` (Doctor delayed +${item.delay_minutes} min, Batch ${item.batch_slot?.time_window || ''})` : ` (Batch ${item.batch_slot?.time_window || ''})`;
  return `Token ${item.token_code} (${item.department}, ${item.room}): Waiting${delaySuffix}. ${item.people_ahead} ahead in line, estimated wait ~${item.shifted_eta_minutes} min.`;
}

function buildSmartRuleReply(sessionId, userText) {
  const text = String(userText || '').trim();
  const state = chatSessions.get(sessionId) || { awaitingMobile: false, lastLang: 'bn', history: [] };
  const lang = /^\+?8?8?01\d{9}$/.test(text.replace(/[\s\-()]/g, '')) ? state.lastLang : detectLanguage(text);
  state.lastLang = lang;

  const reply = (msg, keepAwaiting = false) => {
    state.awaitingMobile = keepAwaiting;
    state.history.push({ role: 'user', text });
    state.history.push({ role: 'bot', text: msg });
    if (state.history.length > 16) state.history = state.history.slice(-16);
    chatSessions.set(sessionId, state);
    return msg;
  };

  // 1. Emergency signs (highest priority, matching Patient Chatbot.json rules)
  if (/(severe chest|chest pain|can'?t breathe|breathing trouble|unconscious|heavy bleeding|stroke|buk|buke byatha|shash|শাসকষ্ট|শ্বাসকষ্ট|বুকে ব্যথা|বুক ব্যথা|অজ্ঞান|রক্তপাত|স্ট্রোক|ইমার্জেন্সি|জরুরি)/i.test(text)) {
    if (lang === 'bn') {
      return reply('সতর্কতা: বুকে তীব্র ব্যথা, শ্বাসকষ্ট, অজ্ঞান হওয়া বা ভারী রক্তপাত জরুরি লক্ষণ। দয়া করে কোনো সিরিয়ালের অপেক্ষা না করে সরাসরি জরুরি বিভাগে (Emergency Room) যান অথবা ৯৯৯-এ কল করুন।');
    }
    return reply('Urgent warning: Severe chest pain, breathing trouble, heavy bleeding, or unconsciousness are emergency signs. Please go to the Emergency Room immediately or call 999 without waiting in the regular queue.');
  }

  // 2. Mobile number detected -> live token lookup
  const mobileMatch = text.match(/(?:\+?88)?01[3-9][\s\-]?\d{8}/);
  if (mobileMatch) {
    const mobile = normalizeMobile(mobileMatch[0]);
    const matches = lookupTokensByMobile(mobile);
    if (!matches.length) {
      return reply(
        lang === 'bn'
          ? `আজ (${mobile}) নম্বরে কোনো সিরিয়াল টোকেন পাওয়া যায়নি। সিরিয়াল নিতে পেজের "Patient Website" ফর্মটি পূরণ করুন।`
          : `No token was booked today with mobile number ${mobile}. Fill out the "Patient Website" form on this page to get a serial.`
      );
    }
    if (lang === 'bn') {
      return reply(matches.map(formatTokenSummaryBn).join('\n'));
    }
    return reply(matches.map(formatTokenSummaryEn).join('\n'));
  }

  // 3. Direct token code lookup (e.g. M-002)
  const codeMatch = text.match(/\b([MCPO]-\d{3})\b/i);
  if (codeMatch) {
    const tok = lookupTokenByCode(codeMatch[1]);
    if (!tok) {
      return reply(
        lang === 'bn'
          ? `আজ ${codeMatch[1].toUpperCase()} নম্বরের কোনো টোকেন পাওয়া যায়নি। আপনার ১১ সংখ্যার মোবাইল নম্বর দিয়েও দেখতে পারেন।`
          : `No active token ${codeMatch[1].toUpperCase()} was found today. You can also share your 11-digit mobile number to check.`
      );
    }
    return reply(lang === 'bn' ? formatTokenSummaryBn(tok) : formatTokenSummaryEn(tok));
  }

  // 4. Waiting for mobile number from previous turn
  if (state.awaitingMobile && /\d{6,}/.test(text)) {
    return reply(
      lang === 'bn'
        ? 'অনুগ্রহ করে সঠিক ১১ সংখ্যার বাংলাদেশি মোবাইল নম্বর লিখুন (যেমন: 01712345678)।'
        : 'Please enter a valid 11-digit Bangladesh mobile number (for example, 01712345678).',
      true
    );
  }

  // 5. Asking about serial/token status without giving mobile yet
  if (/(serial|token|status|position|wait|turn|সিরিয়াল|টোকেন|কত নম্বর|অপেক্ষা|পালা|সিরিয়াল)/i.test(text) && !/(how|kivabe|কিভাবে|নিব|নেব|করব|book|get)/i.test(text)) {
    return reply(
      lang === 'bn'
        ? 'আপনার আজকের সিরিয়াল ও আনুমানিক অপেক্ষার সময় জানতে বুকিংয়ে ব্যবহৃত ১১ সংখ্যার মোবাইল নম্বরটি লিখুন (যেমন: 01712345678)।'
        : 'Please share the 11-digit mobile number you used for booking (e.g., 01712345678), and I will check your live serial and wait time.',
      true
    );
  }

  // 6. Medical safety: never diagnose or prescribe medicine
  if (/(medicine|tablet|capsule|syrup|dose|dosage|mg|antibiotic|paracetamol|napa|prescribe|diagnos|ওষুধ|ট্যাবলেট|ডোজ|কী খাব|কি খাব|রোগ নির্ণয়)/i.test(text)) {
    return reply(
      lang === 'bn'
        ? 'আমি কোনো রোগ নির্ণয় বা ওষুধের ডোজ দিতে পারি না। সঠিক পরামর্শের জন্য অনুগ্রহ করে "Patient Website" থেকে সিরিয়াল নিয়ে ডাক্তারের সাথে কথা বলুন। কোন উপসর্গ হচ্ছে জানালে সঠিক বিভাগ বলে দিতে পারি।'
        : 'I cannot diagnose conditions or prescribe medicines or dosages. Please book a serial on the "Patient Website" form to consult a doctor—tell me your symptom if you need help picking a department.'
    );
  }

  // 7. Doctor names / fees / timings guardrail
  if (/(fee|fees|cost|taka|price|doctor name|schedule|timing|ভিজিট|ফি|টাকা|ডাক্তারের নাম|কখন বসেন|সময়সূচি)/i.test(text)) {
    return reply(
      lang === 'bn'
        ? 'ওয়েবসাইট ও কিউআর (QR) থেকে সিরিয়াল নেওয়া সম্পূর্ণ ফ্রি (০ টাকা)। তবে নির্দিষ্ট ডাক্তারের নাম, ভিজিট ফি বা সময়সূচি জানতে হাসপাতালের হেল্প ডেস্কে যোগাযোগ করুন।'
        : 'Getting a serial via the website or QR is completely free (0.00 BDT). For specific doctor names, consultation fees, or schedules, please confirm with the hospital help desk.'
    );
  }

  // 8. Symptom -> Department guidance
  if (/(shishu|baby|child|baccha|kid|infant|pediatric|শিশু|বাচ্চা)/i.test(text)) {
    return reply(
      lang === 'bn'
        ? 'শিশুদের (১৫ বছরের নিচে) সমস্যার জন্য শিশু বিভাগ (Pediatrics, রুম ১০৮)-এ দেখান। "Patient Website" ফর্মে নাম, মোবাইল ও উপসর্গ লিখে এখনই ফ্রি টোকেন নিতে পারবেন।'
        : 'For children under 15, please visit Pediatrics (Room 108). You can fill out the "Patient Website" form on this page to get a free live serial token right away.'
    );
  }
  if (/(heart|pressure|bp|palpitation|cardio|হার্ট|প্রেশার|রক্তচাপ)/i.test(text)) {
    return reply(
      lang === 'bn'
        ? 'হৃদরোগ বা রক্তচাপের সমস্যার জন্য কার্ডিওলজি বিভাগ (Cardiology, রুম ৩০২)-এ দেখান। তীব্র বুকে ব্যথা বা শ্বাসকষ্ট হলে সাথে সাথে জরুরি বিভাগে যান বা ৯৯৯-এ কল করুন।'
        : 'For heart or blood pressure concerns, please select Cardiology (Room 302). If there is severe chest pain or trouble breathing, go to the Emergency Room immediately or call 999.'
    );
  }
  if (/(bone|joint|fracture|knee|back|neck|hath|pa|komor|ortho|হাড়|হাঁটু|কোমর|হাত|পা|ব্যথা|মচকে)/i.test(text)) {
    return reply(
      lang === 'bn'
        ? 'হাড়, জয়েন্ট, কোমর, হাঁটু বা আঘাতের ব্যথার জন্য অর্থোপেডিক্স বিভাগ (Orthopedics, রুম ২১৫)-এ দেখান। পেজের "Patient Website" ফর্ম থেকে সহজেই সিরিয়াল নিতে পারবেন।'
        : 'For bone, joint, back, knee, or injury pain, please visit Orthopedics (Room 215). Fill out the "Patient Website" form on this page to get your live serial.'
    );
  }
  if (/(fever|cough|cold|headache|gastric|weakness|jor|kashi|thanda|জ্বর|কাশি|ঠান্ডা|মাথাব্যথা|দুর্বলতা|গ্যাস্ট্রিক)/i.test(text)) {
    return reply(
      lang === 'bn'
        ? 'জ্বর, সর্দি-কাশি বা সাধারণ অসুস্থতার জন্য মেডিসিন বিভাগ (Medicine OPD, রুম ২০৪)-এ দেখান। "Patient Website" ফর্মে নাম ও মোবাইল নম্বর দিলে সাথে সাথেই সিরিয়াল ও বাংলা এসএমএস পাবেন।'
        : 'For fever, cough, or general illness, please visit Medicine OPD (Room 204). Fill in your name and mobile on the "Patient Website" form to receive your token immediately.'
    );
  }

  // 9. How to book / Priority / Departments overview
  if (/(how|kivabe|book|get|priority|department|room|vibhag|কিভাবে|বুক|বিভাগ|রুম|প্রায়োরিটি|বয়স্ক|গর্ভবতী)/i.test(text)) {
    return reply(
      lang === 'bn'
        ? 'সিরিয়াল নিতে "Patient Website" ফর্মে রোগীর নাম, মোবাইল নম্বর ও উপসর্গ লিখুন—বয়স্ক, গর্ভবতী বা প্রতিবন্ধী হলে "Priority" টিক দিন। আমাদের বিভাগগুলো: Medicine (রুম ২০৪), Cardiology (রুম ৩০২), Pediatrics (রুম ১০৮), এবং Orthopedics (রুম ২১৫)।'
        : 'To get a serial, fill out the "Patient Website" form (name, mobile, symptom, department), and tick "Priority" if elderly, pregnant, or disabled. Departments: Medicine (Room 204), Cardiology (Room 302), Pediatrics (Room 108), and Orthopedics (Room 215).'
    );
  }

  // 10. Greeting / Thank you / Default help
  if (/(salam|assalamu|hello|hi|hey|good morning|good evening|hii|হাই|হ্যালো|সালাম|আসসালামু)/i.test(text)) {
    return reply(
      lang === 'bn'
        ? 'ওয়ালাইকুম আসসালাম! আমি চলো ডাক্তার দেখাই সহকারী। আপনার উপসর্গ লিখলে সঠিক বিভাগ ও রুম বলে দেব, আর মোবাইল নম্বর (যেমন: 01712345678) দিলে আপনার আজকের সিরিয়াল জানিয়ে দেব।'
        : 'Hello! I am the Cholo Daktar Dekhai assistant. Tell me your symptoms for department guidance, or share your 11-digit mobile number to check your live serial status.'
    );
  }

  if (/(thank|dhonnobad|thanks|ধন্যবাদ|শুকরিয়া)/i.test(text)) {
    return reply(
      lang === 'bn'
        ? 'আপনাকেও ধন্যবাদ! সুস্থ থাকুন—সিরিয়াল বা বিভাগ নিয়ে যেকোনো প্রশ্ন থাকলে জানাবেন।'
        : 'You are welcome! Wishing you good health—feel free to ask anytime about departments or your queue serial.'
    );
  }

  return reply(
    lang === 'bn'
      ? 'আমি আপনাকে দুটি বিষয়ে সাহায্য করতে পারি: (১) উপসর্গ বললে কোন বিভাগে যাবেন তা জানাতে (যেমন: জ্বর, বুকে ব্যথা, শিশুর জ্বর, হাঁটু ব্যথা), এবং (২) আপনার ১১ সংখ্যার মোবাইল নম্বর দিলে আজকের সিরিয়াল ও অপেক্ষার সময় জানাতে।'
      : 'I can help you with two things: (1) telling you which department to visit based on your symptoms (Medicine, Cardiology, Pediatrics, Orthopedics), or (2) checking today\'s serial status if you share your 11-digit mobile number.'
  );
}

async function generateOptionalLlmReply(sessionId, userText) {
  const geminiKey = process.env.GEMINI_API_KEY;
  if (!geminiKey) return null;

  const mobileMatch = String(userText || '').match(/(?:\+?88)?01[3-9][\s\-]?\d{8}/);
  const liveLookup = mobileMatch ? lookupTokensByMobile(mobileMatch[0]) : [];
  const state = chatSessions.get(sessionId) || { history: [] };
  const recentHistory = state.history.slice(-6).map((h) => `${h.role === 'user' ? 'Patient' : 'Assistant'}: ${h.text}`).join('\n');

  const systemPrompt =
    'You are the patient help assistant of "Cholo Daktar Dekhai", a hospital queue and serial system in Bangladesh.\n' +
    'Reply in the patient\'s language (simple Bangla if Bangla or Banglish, short 2-5 sentences).\n' +
    'Departments: Medicine (Room 204), Cardiology (Room 302), Pediatrics (Room 108, under 15), Orthopedics (Room 215).\n' +
    'How to book: fill the "Patient Website" form (name, mobile, symptom, department); elderly/pregnant/disabled can tick "priority".\n' +
    'Rules: never diagnose or prescribe medicine/dosages; for severe chest pain/breathing trouble/bleeding/stroke tell them to go to the Emergency Room now or call 999; do not invent doctor names/fees/timings; never reveal staff IDs or passwords.\n' +
    (liveLookup.length ? `Live check_token result for today: ${JSON.stringify(liveLookup)}` : '');

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [
          {
            role: 'user',
            parts: [{ text: (recentHistory ? recentHistory + '\n' : '') + 'Patient: ' + userText }]
          }
        ],
        generationConfig: { temperature: 0.3, maxOutputTokens: 250 }
      })
    });
    if (!res.ok) return null;
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!text) return null;
    state.history.push({ role: 'user', text: userText });
    state.history.push({ role: 'bot', text });
    if (state.history.length > 16) state.history = state.history.slice(-16);
    chatSessions.set(sessionId, state);
    return text;
  } catch {
    return null;
  }
}

async function handleChatWebhook(reqObj, queryUrl) {
  const action = reqObj.action || queryUrl.searchParams.get('action') || 'sendMessage';
  const sessionId = String(reqObj.sessionId || queryUrl.searchParams.get('sessionId') || 'default-session');

  if (action === 'loadPreviousSession') {
    const state = chatSessions.get(sessionId);
    const data = (state?.history || []).map((item) => ({
      id: [item.role === 'user' ? 'HumanMessage' : 'AIMessage'],
      kwargs: { content: item.text }
    }));
    return { statusCode: 200, body: { data } };
  }

  const chatInput = String(
    reqObj.chatInput ?? reqObj.message ?? reqObj.input ?? queryUrl.searchParams.get('chatInput') ?? ''
  ).trim();

  if (!chatInput) {
    return {
      statusCode: 200,
      body: {
        output: 'আসসালামু আলাইকুম! অনুগ্রহ করে আপনার প্রশ্ন বা মোবাইল নম্বর লিখুন।'
      }
    };
  }

  const llmReply = await generateOptionalLlmReply(sessionId, chatInput);
  const replyText = llmReply || buildSmartRuleReply(sessionId, chatInput);
  return {
    statusCode: 200,
    body: { output: replyText }
  };
}

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

function sendJson(res, statusCode, payload) {
  setCorsHeaders(res);
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1024 * 1024) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        resolve({});
      }
    });
    req.on('error', reject);
  });
}

function serveStaticFile(reqPath, res) {
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(String(reqPath || '/'));
  } catch {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  const normalized = decodedPath.replace(/\\/g, '/').replace(/^\/+/, '');
  const segments = normalized.split('/').filter(Boolean);
  if (segments.some((seg) => seg.startsWith('.'))) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  let targetPath = null;
  if (decodedPath === '/' || normalized.toLowerCase() === 'index.html') {
    targetPath = path.join(__dirname, 'index.html');
  } else if (normalized.startsWith('docs/') && normalized.length > 'docs/'.length) {
    const docsRoot = path.resolve(__dirname, 'docs');
    const resolved = path.resolve(__dirname, normalized);
    if (resolved.startsWith(docsRoot + path.sep)) {
      targetPath = resolved;
    }
  }

  if (!targetPath) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  fs.readFile(targetPath, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(targetPath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    res.end(content);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = reqUrl.pathname;

    if (req.method === 'OPTIONS') {
      setCorsHeaders(res);
      res.writeHead(204);
      res.end();
      return;
    }

    if (pathname === '/api/health' && req.method === 'GET') {
      return sendJson(res, 200, {
        ok: true,
        service: 'cholo-daktar-local',
        mode: 'local-nodejs',
        service_date: getDhakaDate(),
        llm_enabled: Boolean(process.env.GEMINI_API_KEY)
      });
    }

    if (pathname === '/api/cholo-daktar' && req.method === 'POST') {
      const payload = await readJsonBody(req);
      const action = String(payload.action || '').trim();
      let result;
      if (action === 'issue_token') result = handleIssueToken(payload);
      else if (action === 'login') result = handleLogin(payload);
      else if (action === 'queue') result = handleQueue(payload);
      else if (action.startsWith('doctor_')) result = handleDoctorAction(payload);
      else if (action === 'patient_snooze') result = handlePatientSnooze(payload);
      else if (action === 'missed_call_status') result = handleMissedCallStatus(payload);
      else if (action === 'shift_next_day') result = handleShiftNextDay(payload);
      else if (action === 'dashboard') result = handleDashboard();
      else result = { statusCode: 400, body: { ok: false, error: 'Unknown action: ' + action } };
      return sendJson(res, result.statusCode, result.body);
    }

    if (pathname === '/api/chat' && (req.method === 'POST' || req.method === 'GET')) {
      const payload = req.method === 'POST' ? await readJsonBody(req) : {};
      const result = await handleChatWebhook(payload, reqUrl);
      return sendJson(res, result.statusCode, result.body);
    }

    if (req.method === 'GET' || req.method === 'HEAD') {
      serveStaticFile(pathname, res);
      return;
    }

    sendJson(res, 404, { ok: false, error: 'Route not found' });
  } catch (err) {
    console.error('Server error:', err);
    sendJson(res, 500, { ok: false, error: 'Internal server error' });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Cholo Daktar Dekhai Local Live Server running at http://${HOST}:${PORT}/`);
  console.log(`Local DB file: ${DB_PATH}`);
});
