require('dotenv').config();
const express = require('express');
const path = require('path');
const { pool, initDb } = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;
const APP_NAME = process.env.APP_NAME || 'My Store';
const PARTNER_NAME = process.env.PARTNER_NAME || 'Partner Store';
const PARTNER_API_URL = (process.env.PARTNER_API_URL || '').replace(/\/+$/, '');

app.use(express.json({ limit: '100kb' }));
app.use(express.static(path.join(__dirname, 'public')));

function validateProduct(body) {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  const price = Number(body.price);
  if (!name || name.length > 120) return 'Name is required and must be at most 120 characters';
  if (!Number.isFinite(price) || price < 0) return 'Price must be a non-negative number';
  return { name, description, price };
}

app.get('/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', app: APP_NAME, database: 'connected' });
  } catch {
    res.status(503).json({ status: 'error', app: APP_NAME, database: 'unavailable' });
  }
});

// Own data: this app's database only.
app.get('/api/products', async (_req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT id, name, description, price::text, created_at FROM products ORDER BY id DESC'
    );
    res.json(rows);
  } catch (error) {
    console.error('GET products:', error.message);
    res.status(500).json({ error: 'Could not retrieve local products' });
  }
});

app.get('/api/products/:id', async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT id, name, description, price::text, created_at FROM products WHERE id = $1',
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Product not found' });
    res.json(rows[0]);
  } catch {
    res.status(400).json({ error: 'Invalid product ID' });
  }
});

app.post('/api/products', async (req, res) => {
  const product = validateProduct(req.body);
  if (typeof product === 'string') return res.status(400).json({ error: product });
  try {
    const { rows } = await pool.query(
      'INSERT INTO products (name, description, price) VALUES ($1, $2, $3) RETURNING id, name, description, price::text, created_at',
      [product.name, product.description, product.price]
    );
    res.status(201).json(rows[0]);
  } catch (error) {
    console.error('POST products:', error.message);
    res.status(500).json({ error: 'Could not create product' });
  }
});

app.put('/api/products/:id', async (req, res) => {
  const product = validateProduct(req.body);
  if (typeof product === 'string') return res.status(400).json({ error: product });
  try {
    const { rows } = await pool.query(
      'UPDATE products SET name=$1, description=$2, price=$3 WHERE id=$4 RETURNING id, name, description, price::text, created_at',
      [product.name, product.description, product.price, req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Product not found' });
    res.json(rows[0]);
  } catch (error) {
    console.error('PUT products:', error.message);
    res.status(400).json({ error: 'Could not update product' });
  }
});

app.delete('/api/products/:id', async (req, res) => {
  try {
    const result = await pool.query('DELETE FROM products WHERE id=$1', [req.params.id]);
    if (!result.rowCount) return res.status(404).json({ error: 'Product not found' });
    res.json({ deleted: true, id: Number(req.params.id) });
  } catch {
    res.status(400).json({ error: 'Could not delete product' });
  }
});

// External data is fetched server-to-server. It is never read from the partner DB.
app.get('/api/external-products', async (_req, res) => {
  if (!PARTNER_API_URL) {
    return res.json({
      source: PARTNER_NAME, available: false, products: [],
      error: 'Partner API URL is not configured'
    });
  }
  try {
    const response = await fetch(`${PARTNER_API_URL}/api/products`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(5000)
    });
    if (!response.ok) throw new Error(`Partner returned HTTP ${response.status}`);
    const products = await response.json();
    if (!Array.isArray(products)) throw new Error('Partner API returned an invalid format');
    res.json({ source: PARTNER_NAME, available: true, products });
  } catch (error) {
    console.warn('Partner API unavailable:', error.message);
    res.status(200).json({
      source: PARTNER_NAME,
      available: false,
      products: [],
      error: 'Partner API is temporarily unavailable'
    });
  }
});

app.get('/api/config', (_req, res) => {
  res.json({ appName: APP_NAME, partnerName: PARTNER_NAME });
});

async function start() {
  await initDb();
  app.listen(PORT, () => console.log(`${APP_NAME} listening on ${PORT}`));
}

start().catch(error => {
  console.error('Startup failed:', error);
  process.exit(1);
});
