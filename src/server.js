require("dotenv").config();

const express = require("express");
const session = require("express-session");
const SQLiteStore = require("connect-sqlite3")(session);
const Database = require("better-sqlite3");
const bcrypt = require("bcryptjs");
const multer = require("multer");
const sharp = require("sharp");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const Stripe = require("stripe");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const app = express();
app.set("trust proxy", 1);
const PORT = Number(process.env.PORT || 3000);
const ROOT = path.join(__dirname, "..");
const DATA = path.join(ROOT, "data");
const UPLOADS = path.join(ROOT, "uploads");
const ORIGINALS = path.join(UPLOADS, "private");
const PREVIEWS = path.join(UPLOADS, "previews");
for (const dir of [DATA, ORIGINALS, PREVIEWS]) fs.mkdirSync(dir, { recursive: true });

const db = new Database(path.join(DATA, "framemarket.sqlite"));
db.pragma("journal_mode = WAL");
db.exec(`
CREATE TABLE IF NOT EXISTS products (
 id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, description TEXT DEFAULT '',
 category TEXT DEFAULT 'Digital assets', price_cents INTEGER NOT NULL,
 currency TEXT DEFAULT 'usd', licence TEXT DEFAULT 'Personal use',
 original_file TEXT NOT NULL, preview_file TEXT, mime_type TEXT,
 created_at TEXT DEFAULT CURRENT_TIMESTAMP, deleted INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS payment_methods (
 id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, kind TEXT NOT NULL,
 enabled INTEGER DEFAULT 0, details TEXT DEFAULT ''
);
CREATE TABLE IF NOT EXISTS orders (
 id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER NOT NULL,
 email TEXT NOT NULL, amount_cents INTEGER NOT NULL, currency TEXT DEFAULT 'usd',
 status TEXT DEFAULT 'pending', stripe_session_id TEXT, download_token TEXT,
 token_expires_at INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
`);

const USDT_NETWORK = "BEP20";
const USDT_CURRENCY = "USDT";
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 300 }));
app.use(session({
  store: new SQLiteStore({ db: "sessions.sqlite", dir: DATA }),
  secret: process.env.SESSION_SECRET || "development-only-change-this-secret",
  resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 8 * 60 * 60 * 1000 }
}));
app.use(express.static(path.join(ROOT, "public")));

const stripe = process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;
const upload = multer({
  dest: path.join(UPLOADS, "tmp"),
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
    cb(allowed.includes(file.mimetype) ? null : new Error("Only JPG, PNG, WEBP and PDF files are accepted."), allowed.includes(file.mimetype));
  }
});

function adminOnly(req, res, next) {
  if (!req.session.admin) return res.status(401).json({ error: "Admin login required." });
  next();
}
function safeProduct(p) {
  return { id: p.id, title: p.title, description: p.description, category: p.category,
    price_cents: p.price_cents, currency: p.currency, licence: p.licence,
    preview_url: p.preview_file ? `/previews/${path.basename(p.preview_file)}` : null,
    created_at: p.created_at };
}

app.post("/api/admin/login", async (req, res) => {
  const { email, password } = req.body || {};
  const expectedEmail = process.env.ADMIN_EMAIL || "admin@example.com";
  const expectedPassword = process.env.ADMIN_PASSWORD || "change-this-password";
  if (email !== expectedEmail || password !== expectedPassword) return res.status(401).json({ error: "Invalid credentials." });
  req.session.admin = true;
  res.json({ ok: true });
});
app.post("/api/admin/logout", (req, res) => req.session.destroy(() => res.json({ ok: true })));
app.get("/api/admin/me", (req, res) => res.json({ authenticated: !!req.session.admin }));

app.get("/api/products", (_req, res) => {
  const rows = db.prepare("SELECT * FROM products WHERE deleted=0 ORDER BY id DESC").all();
  res.json(rows.map(safeProduct));
});
app.post("/api/admin/products", adminOnly, upload.single("file"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "Choose a product file." });
    const title = String(req.body.title || "").trim();
    const price = Number(req.body.price);
    if (!title || !Number.isFinite(price) || price < 0) {
      fs.unlinkSync(req.file.path);
      return res.status(400).json({ error: "A title and valid non-negative price are required." });
    }
    const ext = path.extname(req.file.originalname).toLowerCase() || ".bin";
    const id = crypto.randomUUID();
    const originalPath = path.join(ORIGINALS, id + ext);
    fs.renameSync(req.file.path, originalPath);
    let previewPath = null;
    if (req.file.mimetype.startsWith("image/")) {
  previewPath = path.join(PREVIEWS, id + ".webp");

  const resized = await sharp(originalPath)
    .rotate()
    .resize({ width: 1000, withoutEnlargement: true })
    .toBuffer();

  const { width, height } = await sharp(resized).metadata();

  const fontSize = Math.max(
    8,
    Math.min(32, Math.floor(Math.min(width, height) / 5))
  );

  const watermark = Buffer.from(
    `<svg width="${width}" height="${height}">
      <text x="50%" y="55%" text-anchor="middle"
      font-size="${fontSize}" fill="white" opacity=".8">
      FRAMEMARKET PREVIEW</text>
    </svg>`
  );

  await sharp(resized)
    .blur(8)
    .composite([{ input: watermark, gravity: "center" }])
    .webp({ quality: 78 })
    .toFile(previewPath);
    }
    const info = db.prepare(`INSERT INTO products
      (title,description,category,price_cents,currency,licence,original_file,preview_file,mime_type)
      VALUES (?,?,?,?,?,?,?,?,?)`).run(title, req.body.description || "", req.body.category || "Digital assets",
      Math.round(price * 100), (req.body.currency || "usd").toLowerCase(), req.body.licence || "Personal use",
      originalPath, previewPath, req.file.mimetype);
    res.status(201).json({ ok: true, id: info.lastInsertRowid });
  } catch (e) {
    if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    res.status(500).json({ error: "Upload failed.", detail: e.message });
  }
});
app.delete("/api/admin/products/:id", adminOnly, (req, res) => {
  const result = db.prepare("UPDATE products SET deleted=1 WHERE id=?").run(Number(req.params.id));
  res.json({ ok: result.changes > 0 });
});

app.get("/api/admin/payment-methods", adminOnly, (_req, res) => res.json(db.prepare("SELECT * FROM payment_methods ORDER BY id").all()));
app.post("/api/admin/payment-methods", adminOnly, (req, res) => {
  const { name, kind, details = "" } = req.body || {};
  if (!name || !["stripe", "manual"].includes(kind)) return res.status(400).json({ error: "Name and supported kind are required." });
  const info = db.prepare("INSERT INTO payment_methods(name,kind,details,enabled) VALUES(?,?,?,0)").run(name, kind, details);
  res.status(201).json({ id: info.lastInsertRowid });
});
app.patch("/api/admin/payment-methods/:id", adminOnly, (req, res) => {
  const enabled = req.body.enabled ? 1 : 0;
  const result = db.prepare("UPDATE payment_methods SET enabled=? WHERE id=?").run(enabled, Number(req.params.id));
  res.json({ ok: result.changes > 0 });
});
app.delete("/api/admin/payment-methods/:id", adminOnly, (req, res) => {
  const result = db.prepare("DELETE FROM payment_methods WHERE id=?").run(Number(req.params.id));
  res.json({ ok: result.changes > 0 });
});

app.post("/api/checkout", async (req, res) => {
  try {
    if (!stripe) return res.status(503).json({ error: "Online checkout is not configured yet." });
    const product = db.prepare("SELECT * FROM products WHERE id=? AND deleted=0").get(Number(req.body.productId));
    const email = String(req.body.email || "").trim();
    if (!product || !email) return res.status(400).json({ error: "Valid product and email required." });
    const order = db.prepare("INSERT INTO orders(product_id,email,amount_cents,currency) VALUES(?,?,?,?)")
      .run(product.id, email, product.price_cents, product.currency);
    const base = process.env.PUBLIC_BASE_URL || `http://localhost:${PORT}`;
    const checkout = await stripe.checkout.sessions.create({
      mode: "payment", customer_email: email,
      line_items: [{ quantity: 1, price_data: { currency: product.currency, unit_amount: product.price_cents,
        product_data: { name: product.title, description: product.licence } } }],
      success_url: `${base}/?payment=success`, cancel_url: `${base}/?payment=cancelled`,
      metadata: { orderId: String(order.lastInsertRowid) }
    });
    db.prepare("UPDATE orders SET stripe_session_id=? WHERE id=?").run(checkout.id, order.lastInsertRowid);
    res.json({ url: checkout.url });
  } catch (e) { res.status(500).json({ error: "Could not create checkout.", detail: e.message }); }
});

// Starter verification endpoint. Production deployments must use a signed Stripe webhook.
app.post("/api/verify-payment", async (req, res) => {
  try {
    if (!stripe) return res.status(503).json({ error: "Payments are not configured." });
    const sessionId = String(req.body.sessionId || "");
    const checkout = await stripe.checkout.sessions.retrieve(sessionId);
    if (checkout.payment_status !== "paid") return res.status(402).json({ error: "Payment not confirmed." });
    const order = db.prepare("SELECT * FROM orders WHERE stripe_session_id=?").get(sessionId);
    if (!order) return res.status(404).json({ error: "Order not found." });
    const token = crypto.randomBytes(32).toString("hex");
    const expires = Math.floor(Date.now() / 1000) + 24 * 60 * 60;
    db.prepare("UPDATE orders SET status='paid',download_token=?,token_expires_at=? WHERE id=?").run(token, expires, order.id);
    res.json({ download_url: `/download/${token}` });
  } catch (e) { res.status(400).json({ error: "Payment verification failed.", detail: e.message }); }
});
app.get("/download/:token", (req, res) => {
  const order = db.prepare("SELECT * FROM orders WHERE download_token=? AND status='paid'").get(req.params.token);
  if (!order || !order.token_expires_at || order.token_expires_at < Math.floor(Date.now() / 1000)) return res.status(404).send("Download link expired or invalid.");
  const product = db.prepare("SELECT * FROM products WHERE id=?").get(order.product_id);
  if (!product || !fs.existsSync(product.original_file)) return res.status(404).send("File unavailable.");
  res.download(product.original_file);
});
app.get("/api/admin/orders", adminOnly, (_req, res) => res.json(db.prepare("SELECT id,product_id,email,amount_cents,currency,status,created_at FROM orders ORDER BY id DESC").all()));

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(400).json({ error: err.message || "Request failed." });
});
app.listen(PORT, () => console.log(`FrameMarket starter running on port ${PORT}`));
