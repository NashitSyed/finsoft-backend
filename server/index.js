import express from "express";
import cors from "cors";
import fs from "fs";
import path from "path";
import dotenv from "dotenv";
import nodemailer from "nodemailer";
import { fileURLToPath } from "url";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DB_FILE = path.join(__dirname, "finsoft-db.json");

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

const DEFAULT_DB = {
  leads: [],
  views: [],
  catalog: null,
  taxRules: {
    US: { ssWageCap: 184500 },
    CA: { ympe: 74600, bpaMax: 16452 },
  },
};

function readDB() {
  try {
    if (!fs.existsSync(DB_FILE)) {
      fs.writeFileSync(DB_FILE, JSON.stringify(DEFAULT_DB, null, 2));
      return { ...DEFAULT_DB };
    }
    const raw = JSON.parse(fs.readFileSync(DB_FILE, "utf-8"));
    return {
      leads: Array.isArray(raw.leads) ? raw.leads : [],
      views: Array.isArray(raw.views) ? raw.views : [],
      catalog: raw.catalog || null,
      taxRules: raw.taxRules || DEFAULT_DB.taxRules,
    };
  } catch {
    return { ...DEFAULT_DB };
  }
}

function writeDB(data) {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
  } catch (err) {
    console.error("DB write error:", err);
  }
}

const VALID_TOKENS = new Set([
  "password",
  "admin123",
  "finsoft2026",
  "ops2026",
]);

function requireAdmin(req, res, next) {
  const auth = req.headers.authorization || "";
  const token = auth.replace(/^Bearer\s+/i, "").trim();
  if (!token || !VALID_TOKENS.has(token)) {
    return res.status(401).json({ error: "Unauthorized workspace token" });
  }
  next();
}
async function sendLeadEmailNotification(lead) {
  const user = process.env.SMTP_USER || process.env.EMAIL_USER;
  const pass = process.env.SMTP_PASS || process.env.EMAIL_PASS;
  const to = process.env.NOTIFY_EMAIL || user;
  if (!user || !pass) return;

  try {
    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: { user, pass },
    });

    await transporter.sendMail({
      from: `"FinSoft Advisory Desk" <${user}>`,
      to,
      subject: `New FinSoft Briefing: ${lead.name} (${lead.package})`,
      text: `Name: ${lead.name}\nEmail: ${lead.email}\nPhone: ${lead.phone || "N/A"}\nPackage: ${lead.package}\nMessage: ${lead.message || "N/A"}`,
    });
  } catch (err) {
    console.error("Email alert skipped:", err.message);
  }
}

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", service: "FinSoft Enterprise API" });
});

app.post("/api/leads", async (req, res) => {
  const db = readDB();
  const body = req.body || {};

  const lead = {
    _id:
      body._id ||
      `lead-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: body.name || "Prospective Client",
    email: body.email || "",
    phone: body.phone || "",
    package: body.package || "Advisory Inquiry",
    message: body.message || "",
    status: body.status || "new",
    dealValue: Number(body.dealValue) || 2199,
    callCount: Number(body.callCount) || 0,
    lastCallNote: body.lastCallNote || "",
    lastContactedAt: body.lastContactedAt || "",
    callHistory: Array.isArray(body.callHistory) ? body.callHistory : [],
    createdAt: body.createdAt || new Date().toISOString(),
  };

  db.leads = [lead, ...db.leads];
  writeDB(db);
  sendLeadEmailNotification(lead);
  res.status(201).json({ success: true, lead });
});

app.get("/api/admin/leads", requireAdmin, (_req, res) => {
  const db = readDB();
  res.json({ leads: db.leads });
});

app.patch("/api/admin/leads/:id", requireAdmin, (req, res) => {
  const db = readDB();
  const { id } = req.params;
  const patch = req.body || {};

  db.leads = db.leads.map((l) => (l._id === id ? { ...l, ...patch } : l));
  writeDB(db);
  res.json({ success: true });
});

app.delete("/api/admin/leads/:id", requireAdmin, (req, res) => {
  const db = readDB();
  db.leads = db.leads.filter((l) => l._id !== req.params.id);
  writeDB(db);
  res.json({ success: true });
});
app.get("/api/catalog", (_req, res) => {
  const db = readDB();
  if (!db.catalog) return res.status(204).end();
  res.json(db.catalog);
});

app.put("/api/admin/catalog", requireAdmin, (req, res) => {
  const db = readDB();
  db.catalog = req.body;
  writeDB(db);
  res.json({ success: true, catalog: db.catalog });
});

app.post("/api/views", (req, res) => {
  const db = readDB();
  const entry = {
    id: req.body?.id || `${Date.now()}`,
    path: req.body?.path || "/",
    city: req.body?.city || "Toronto",
    region: req.body?.region || "Ontario",
    country: req.body?.country || "Canada",
    ip: req.body?.ip || req.ip || "",
    device: req.body?.device || "Desktop",
    timestamp: req.body?.timestamp || new Date().toISOString(),
  };
  db.views = [entry, ...db.views].slice(0, 500);
  writeDB(db);
  res.status(201).json({ success: true });
});

app.get("/api/admin/views", requireAdmin, (_req, res) => {
  const db = readDB();
  res.json({ views: db.views });
});

app.get("/api/tax-rules", (_req, res) => {
  const db = readDB();
  res.json(db.taxRules);
});

app.put("/api/admin/tax-rules", requireAdmin, (req, res) => {
  const db = readDB();
  db.taxRules = {
    US: { ...db.taxRules.US, ...(req.body?.US || {}) },
    CA: { ...db.taxRules.CA, ...(req.body?.CA || {}) },
  };
  writeDB(db);
  res.json({ success: true, taxRules: db.taxRules });
});

app.listen(PORT, () => {
  console.log(`FinSoft Enterprise Backend running on http://localhost:${PORT}`);
});
