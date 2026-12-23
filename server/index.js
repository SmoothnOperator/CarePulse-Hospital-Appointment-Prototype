import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = process.env.PORT || 5000;

function parsePositiveInt(value, fallback) {
  const num = Number(value);
  return Number.isInteger(num) && num > 0 ? num : fallback;
}

function parseTrustProxy(val) {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') {
    return Number.isInteger(val) && val >= 0 ? val : false;
  }
  if (typeof val === 'string') {
    const trimmed = val.trim().toLowerCase();
    if (!trimmed || trimmed === 'false') return false;
    if (trimmed === 'true') return true;
    if (trimmed === 'loopback') return 'loopback';
    if (/^\d+$/.test(trimmed)) {
      const num = Number(trimmed);
      return Number.isSafeInteger(num) && num >= 0 ? num : false;
    }
  }
  return false;
}

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  "connect-src 'self' http://localhost:* http://127.0.0.1:*",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
  "form-action 'self'"
].join('; ');

const PERMISSIONS_POLICY = 'camera=(), microphone=(self), geolocation=(self), payment=()';

function logJson(level, payload) {
  const line = JSON.stringify({
    timestamp: new Date().toISOString(),
    level,
    ...payload
  });
  if (level === 'error') {
    console.error(line);
  } else {
    console.log(line);
  }
}

function createRateLimiter({ maxRequests, windowMs }) {
  const hits = new Map();

  return (req, res, next) => {
    const now = Date.now();
    if (hits.size > 1000) {
      for (const [key, entry] of hits) {
        if (now >= entry.resetAt) hits.delete(key);
      }
    }

    const clientKey = req.ip || req.socket?.remoteAddress || 'unknown';
    let entry = hits.get(clientKey);
    if (!entry || now >= entry.resetAt) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(clientKey, entry);
    }

    entry.count += 1;
    const remaining = Math.max(0, maxRequests - entry.count);
    const resetEpochSeconds = Math.ceil(entry.resetAt / 1000);

    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(resetEpochSeconds));

    if (entry.count > maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      return res.status(429).json({
        success: false,
        error: 'Too many requests, please try again later.'
      });
    }

    return next();
  };
}

// Doctor & Slot Database
const initialDoctors = [
  {
    id: 'doc-1',
    name: 'Dr. Ananya Sharma, MD, DM',
    specialty: 'Cardiology',
    title: 'Senior Cardiologist & Interventional Specialist',
    experience: '14 Yrs Exp',
    languages: 'English, Hindi, Kannada',
    rating: 4.9,
    reviews: 420,
    fee: '₹800 ($10)',
    cabin: 'Room 204 (2nd Floor)',
    cabinNum: '204',
    initials: 'DA',
    colorTheme: 'blue',
    queueLength: 4,
    avgWaitMins: 12,
    slots: [
      { id: 's1', time: '10:30 AM', status: 'fast', label: 'Next Available' },
      { id: 's2', time: '11:15 AM', status: 'available', label: 'Available' },
      { id: 's3', time: '12:00 PM', status: 'available', label: 'Available' },
      { id: 's4', time: '02:30 PM', status: 'limited', label: 'Only 1 Left' },
      { id: 's5', time: '03:45 PM', status: 'available', label: 'Available' },
      { id: 's6', time: '05:00 PM', status: 'booked', label: 'Booked' }
    ]
  },
  {
    id: 'doc-2',
    name: 'Dr. Rajesh Varma, MD (Pediatrics)',
    specialty: 'Pediatrics',
    title: 'Senior Child Specialist & Neonatologist',
    experience: '11 Yrs Exp',
    languages: 'English, Hindi, Telugu',
    rating: 4.9,
    reviews: 310,
    fee: '₹700 ($9)',
    cabin: 'Room 108 (Ground Floor)',
    cabinNum: '108',
    initials: 'RV',
    colorTheme: 'teal',
    queueLength: 2,
    avgWaitMins: 8,
    slots: [
      { id: 's7', time: '11:00 AM', status: 'fast', label: 'Next Available' },
      { id: 's8', time: '11:45 AM', status: 'available', label: 'Available' },
      { id: 's9', time: '01:15 PM', status: 'available', label: 'Available' },
      { id: 's10', time: '04:30 PM', status: 'available', label: 'Available' }
    ]
  },
  {
    id: 'doc-3',
    name: 'Dr. Meera Kulkarni, MS (Ortho)',
    specialty: 'Orthopedics',
    title: 'Spine & Knee Specialist • Arthroscopy Expert',
    experience: '16 Yrs Exp',
    languages: 'English, Hindi, Marathi',
    rating: 4.8,
    reviews: 580,
    fee: '₹900 ($11)',
    cabin: 'Room 312 (3rd Floor)',
    cabinNum: '312',
    initials: 'MK',
    colorTheme: 'purple',
    queueLength: 5,
    avgWaitMins: 18,
    slots: [
      { id: 's11', time: '01:00 PM', status: 'fast', label: 'Next Available' },
      { id: 's12', time: '02:15 PM', status: 'available', label: 'Available' },
      { id: 's13', time: '04:00 PM', status: 'available', label: 'Available' },
      { id: 's14', time: '05:30 PM', status: 'available', label: 'Available' }
    ]
  },
  {
    id: 'doc-4',
    name: 'Dr. Rohan Deshmukh, MD, DM',
    specialty: 'Neurology',
    title: 'Neuro Physician & Stroke Specialist',
    experience: '13 Yrs Exp',
    languages: 'English, Hindi',
    rating: 4.9,
    reviews: 290,
    fee: '₹1000 ($12)',
    cabin: 'Room 401 (4th Floor)',
    cabinNum: '401',
    initials: 'RD',
    colorTheme: 'amber',
    queueLength: 3,
    avgWaitMins: 15,
    slots: [
      { id: 's15', time: '11:30 AM', status: 'fast', label: 'Next Available' },
      { id: 's16', time: '03:00 PM', status: 'available', label: 'Available' },
      { id: 's17', time: '04:45 PM', status: 'available', label: 'Available' }
    ]
  },
  {
    id: 'doc-5',
    name: 'Dr. Priya Nambiar, MD (Dermatology)',
    specialty: 'Dermatology',
    title: 'Cosmetic Dermatologist & Trichologist',
    experience: '9 Yrs Exp',
    languages: 'English, Malayalam, Hindi',
    rating: 4.7,
    reviews: 350,
    fee: '₹750 ($9)',
    cabin: 'Room 215 (2nd Floor)',
    cabinNum: '215',
    initials: 'PN',
    colorTheme: 'teal',
    queueLength: 1,
    avgWaitMins: 5,
    slots: [
      { id: 's18', time: '10:00 AM', status: 'fast', label: 'Next Available' },
      { id: 's19', time: '12:30 PM', status: 'available', label: 'Available' },
      { id: 's20', time: '03:15 PM', status: 'available', label: 'Available' }
    ]
  }
];

// Telemetry & Test Metrics for "Knowing Uncertainty"
const initialTelemetry = {
  totalBookings: 128,
  confidenceTrustRate: '86.4%', // % who trust without calling
  receptionistCallRate: '13.6%', // targeted < 15%
  noShowRate: '7.8%',           // targeted < 12%
  avgBookingSeconds: 24.3,      // under 30 seconds
  activeTriageSessions: 18
};

export function createApp(options = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', parseTrustProxy(options.trustProxy ?? process.env.TRUST_PROXY));

  const doctors = initialDoctors.map(d => ({
    ...d,
    slots: d.slots.map(s => ({ ...s }))
  }));
  const testTelemetry = { ...initialTelemetry };

  const rateLimitMax = parsePositiveInt(
    options.rateLimitMax ?? process.env.RATE_LIMIT_MAX,
    60
  );
  const rateLimitWindowMs = parsePositiveInt(
    options.rateLimitWindowMs ?? process.env.RATE_LIMIT_WINDOW_MS,
    60000
  );
  const apiRateLimiter = createRateLimiter({
    maxRequests: rateLimitMax,
    windowMs: rateLimitWindowMs
  });

  // Structured JSON request logger
  app.use((req, res, next) => {
    const startNs = process.hrtime.bigint();
    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
      const status = res.statusCode;
      const level = status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info';
      logJson(level, {
        method: req.method,
        path: req.originalUrl || req.path,
        status,
        durationMs: Math.round(durationMs * 100) / 100
      });
    });
    next();
  });

  // Security headers
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Content-Security-Policy', CONTENT_SECURITY_POLICY);
    res.setHeader('Permissions-Policy', PERMISSIONS_POLICY);
    next();
  });

  const configuredOrigins = (process.env.CORS_ORIGIN || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  const localOriginRegex = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

  app.use(cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      if (localOriginRegex.test(origin) || configuredOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(null, false);
    }
  }));
  app.use(express.json({ limit: '16kb' }));

  function sendHealth(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      status: 'ok',
      uptimeSeconds: Math.round(process.uptime() * 100) / 100,
      timestamp: new Date().toISOString()
    });
  }

  // Root health endpoint (outside /api rate limit for probes)
  app.get('/health', sendHealth);

  // /api middleware: no-store caching + in-memory rate limiter
  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  }, apiRateLimiter);

  // GET /api/health
  app.get('/api/health', sendHealth);

  // GET /api/doctors
  app.get('/api/doctors', (req, res) => {
    res.json({
      success: true,
      data: doctors,
      timestamp: new Date().toISOString()
    });
  });

  // GET /api/telemetry (Knowing Uncertainty test stats)
  app.get('/api/telemetry', (req, res) => {
    res.json({
      success: true,
      data: testTelemetry
    });
  });

  // POST /api/book
  app.post('/api/book', (req, res) => {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid request body. Expected a JSON object.'
      });
    }

    const { doctorId, slotTime, patientName, patientPhone, reason } = req.body;

    if (
      typeof doctorId !== 'string' ||
      typeof slotTime !== 'string' ||
      typeof patientName !== 'string' ||
      typeof patientPhone !== 'string'
    ) {
      return res.status(400).json({
        success: false,
        error: 'Booking fields (doctorId, slotTime, patientName, patientPhone) must be non-empty strings.'
      });
    }

    const trimmedDoctorId = doctorId.trim();
    const trimmedSlotTime = slotTime.trim();
    const trimmedName = patientName.trim();
    const trimmedPhone = patientPhone.trim();

    if (!trimmedDoctorId || !trimmedSlotTime || !trimmedName || !trimmedPhone) {
      return res.status(400).json({
        success: false,
        error: 'Missing required booking fields (doctorId, slotTime, patientName, patientPhone).'
      });
    }

    if (trimmedDoctorId.length > 64) {
      return res.status(400).json({
        success: false,
        error: 'Invalid doctorId. Must be 64 characters or fewer.'
      });
    }

    if (trimmedSlotTime.length > 32) {
      return res.status(400).json({
        success: false,
        error: 'Invalid slotTime. Must be 32 characters or fewer.'
      });
    }

    if (trimmedName.length > 100) {
      return res.status(400).json({
        success: false,
        error: 'Invalid patientName. Must be 100 characters or fewer.'
      });
    }

    if (reason !== undefined && reason !== null && reason !== '') {
      if (typeof reason !== 'string' || reason.trim().length > 500) {
        return res.status(400).json({
          success: false,
          error: 'Invalid reason. Must be a string of 500 characters or fewer.'
        });
      }
    }

    if (!/^\d{10}$/.test(trimmedPhone)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid patientPhone. Must be a 10-digit numeric phone number.'
      });
    }

    const doctor = doctors.find(d => d.id === trimmedDoctorId);
    if (!doctor) {
      return res.status(404).json({
        success: false,
        error: `Doctor not found for doctorId "${trimmedDoctorId}".`
      });
    }

    const slot = doctor.slots.find(s => s.time === trimmedSlotTime);
    if (!slot) {
      return res.status(404).json({
        success: false,
        error: `Slot "${trimmedSlotTime}" not found for ${doctor.name}.`
      });
    }

    if (slot.status === 'booked') {
      return res.status(409).json({
        success: false,
        error: `Slot "${trimmedSlotTime}" with ${doctor.name} is already booked.`
      });
    }

    const char = ['A', 'B', 'C', 'D'][Math.floor(Math.random() * 4)];
    const num = Math.floor(Math.random() * 25) + 1;
    const tokenNumber = `OPD-${char}${num < 10 ? '0' + num : num}`;

    slot.status = 'booked';
    slot.label = 'Booked';

    const confirmation = {
      tokenNumber,
      patientName: trimmedName,
      patientPhone: trimmedPhone,
      doctorId: doctor.id,
      doctorName: doctor.name,
      specialty: doctor.specialty,
      cabin: doctor.cabin,
      cabinNum: doctor.cabinNum,
      slotTime: trimmedSlotTime,
      bookingDate: new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }),
      simulatedSms: `CarePulse Alert: Confirmed appt for ${trimmedName} with ${doctor.name} today at ${trimmedSlotTime} (${doctor.cabin}). Token: ${tokenNumber}. Live indoor navigation: carepulse.in/nav/${doctor.cabinNum}`
    };

    testTelemetry.totalBookings += 1;

    res.status(201).json({
      success: true,
      data: confirmation
    });
  });

  // Explicit 404 JSON handler for unknown /api/* routes
  app.use('/api', (req, res) => {
    res.status(404).json({
      success: false,
      error: `API route not found: ${req.method} ${req.originalUrl}`
    });
  });

  // Serve frontend in production if built
  const distPath = options.distPath || path.join(__dirname, '..', 'dist');
  app.use(express.static(distPath, {
    setHeaders(res, filePath) {
      const normalized = filePath.replace(/\\/g, '/');
      if (normalized.includes('/assets/')) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      } else if (path.basename(filePath) === 'index.html') {
        res.setHeader('Cache-Control', 'no-cache');
      }
    }
  }));

  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(distPath, 'index.html'), err => {
      if (err && !res.headersSent) {
        res.json({ message: 'CarePulse API running. Start Vite dev server for frontend.' });
      }
    });
  });

  // Global JSON error middleware
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400 && 'body' in err)) {
      return res.status(400).json({
        success: false,
        error: 'Malformed JSON in request body.'
      });
    }
    if (err.type === 'entity.too.large') {
      return res.status(413).json({
        success: false,
        error: 'Request payload exceeds 16kb limit.'
      });
    }
    const status = err.status || err.statusCode || 500;
    logJson('error', {
      method: req.method,
      path: req.originalUrl || req.path,
      status,
      error: err.message || 'Unhandled server error'
    });
    res.status(status).json({
      success: false,
      error: status >= 500 ? 'Internal server error.' : (err.message || 'Request failed.')
    });
  });

  return app;
}

const app = createApp();

const isMainModule = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMainModule) {
  app.listen(PORT, () => {
    logJson('info', { event: 'server_started', port: PORT });
  });
}

export default app;
