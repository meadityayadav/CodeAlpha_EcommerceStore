const express = require('express');
const crypto = require('crypto');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const db = new DatabaseSync(path.join(__dirname, 'store.db'));
db.exec(`
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT, email TEXT UNIQUE, salt TEXT, hash TEXT);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER);
CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY, name TEXT, price INTEGER, icon TEXT, description TEXT);
CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY, user_id INTEGER, total INTEGER, address TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS order_items(order_id INTEGER, product_id INTEGER, qty INTEGER, price INTEGER);
`);

if (!db.prepare('SELECT 1 FROM products').get()) {
  const add = db.prepare('INSERT INTO products(name,price,icon,description) VALUES(?,?,?,?)');
  [['Wireless Headphones', 1999, '🎧', 'Over-ear Bluetooth headphones with 30 hours of battery.'],
   ['Smart Watch', 2499, '⌚', 'Step, sleep and heart-rate tracking with a bright display.'],
   ['Laptop Backpack', 1299, '🎒', 'Water-resistant bag that fits a 15.6 inch laptop.'],
   ['Mechanical Keyboard', 2999, '⌨️', 'Compact keyboard with tactile switches and backlight.'],
   ['Coffee Mug', 349, '☕', '350 ml ceramic mug.'],
   ['Desk Lamp', 899, '💡', 'LED lamp with three brightness levels.']
  ].forEach(p => add.run(...p));
}

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const hashOf = (password, salt) => crypto.scryptSync(password, salt, 64).toString('hex');

function login(res, user) {
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions VALUES(?,?)').run(token, user.id);
  res.json({ token, name: user.name });
}

function auth(req, res, next) {
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  const session = db.prepare('SELECT user_id FROM sessions WHERE token=?').get(token);
  if (!session) return res.status(401).json({ error: 'Please log in' });
  req.userId = session.user_id;
  next();
}

app.post('/api/register', (req, res) => {
  const name = String(req.body.name || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (!name || !email.includes('@') || password.length < 6)
    return res.status(400).json({ error: 'Enter name, valid email and a password of 6+ characters' });
  if (db.prepare('SELECT 1 FROM users WHERE email=?').get(email))
    return res.status(400).json({ error: 'Email already registered' });
  const salt = crypto.randomBytes(16).toString('hex');
  const r = db.prepare('INSERT INTO users(name,email,salt,hash) VALUES(?,?,?,?)')
    .run(name, email, salt, hashOf(password, salt));
  login(res, { id: r.lastInsertRowid, name });
});

app.post('/api/login', (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const user = db.prepare('SELECT * FROM users WHERE email=?').get(email);
  if (!user || hashOf(String(req.body.password || ''), user.salt) !== user.hash)
    return res.status(401).json({ error: 'Wrong email or password' });
  login(res, user);
});

app.get('/api/products', (req, res) => res.json(db.prepare('SELECT * FROM products').all()));

app.post('/api/orders', auth, (req, res) => {
  const address = String(req.body.address || '').trim();
  const items = Array.isArray(req.body.items) ? req.body.items : [];
  if (!address || !items.length) return res.status(400).json({ error: 'Cart and address are required' });
  const find = db.prepare('SELECT price FROM products WHERE id=?');
  let total = 0;
  const lines = [];
  for (const item of items) {
    const id = Number(item?.id), qty = Number(item?.qty);
    const product = Number.isInteger(id) && find.get(id);
    if (!product || !Number.isInteger(qty) || qty < 1 || qty > 20)
      return res.status(400).json({ error: 'Invalid item (quantity 1 to 20)' });
    total += product.price * qty; // price always comes from the database
    lines.push([id, qty, product.price]);
  }
  const orderId = db.prepare('INSERT INTO orders(user_id,total,address) VALUES(?,?,?)')
    .run(req.userId, total, address).lastInsertRowid;
  const add = db.prepare('INSERT INTO order_items VALUES(?,?,?,?)');
  lines.forEach(l => add.run(orderId, ...l));
  res.json({ orderId: Number(orderId), total });
});

app.get('/api/orders', auth, (req, res) => {
  res.json(db.prepare(`SELECT o.id, o.total, o.created,
      group_concat(p.name || ' x ' || i.qty, ', ') AS items
    FROM orders o JOIN order_items i ON i.order_id=o.id JOIN products p ON p.id=i.product_id
    WHERE o.user_id=? GROUP BY o.id ORDER BY o.id DESC`).all(req.userId));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Store running at http://localhost:${PORT}`));
