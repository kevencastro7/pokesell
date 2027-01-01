import express, { NextFunction, Request, Response } from 'express';
import path from 'node:path';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { Pool } from 'pg';
import TCGdex, { Query, SupportedLanguages } from '@tcgdex/sdk';

const app = express();
const port = Number(process.env.PORT || 3001);
const variant = process.env.APP_VARIANT === 'storefront' ? 'storefront' : 'admin';
const adminPassword = process.env.ADMIN_PASSWORD || '';
const sessionSecret = process.env.SESSION_SECRET || adminPassword || 'local-development-only';
const pool = process.env.DATABASE_URL ? new Pool({ connectionString: process.env.DATABASE_URL, ...(process.env.DATABASE_SSL === 'true' ? { ssl: { rejectUnauthorized: false } } : {}) }) : null;
const supportedLanguages = new Set<SupportedLanguages>(['pt', 'en', 'es', 'es-mx', 'fr', 'it', 'de', 'nl', 'pl', 'ru', 'ja', 'ko', 'zh-tw', 'zh-cn', 'id', 'th']);
app.set('trust proxy', 1);
app.use(express.json({ limit: '32kb' }));

type Listing = { id: number; card_id: string; name: string; set_name: string; set_id: string; local_id: string; set_card_count: number | null; set_card_count_official: boolean; variant: string | null; image_url: string | null; rarity: string | null; category: string | null; energy_type: string | null; trainer_type: string | null; language: string; price_cents: number; quantity: number; condition: string; status: string; created_at: string };
type OrderItem = { listing_id: number; card_id: string; name: string; set_name: string; local_id: string; set_card_count: number | null; variant: string | null; condition: string | null; image_url: string | null; language: string; unit_price_cents: number; quantity: number };
type Order = { id: number; buyer_name: string; buyer_phone: string; status: 'pending' | 'delivered'; created_at: string; delivered_at: string | null; items: OrderItem[] };
const localDataPath = path.resolve(process.cwd(), 'data', 'pokesell-local.json');
function loadLocalState(): { listings: Listing[]; orders: Order[]; nextId: number; nextOrderId: number } {
  if (pool || !existsSync(localDataPath)) return { listings: [], orders: [], nextId: 1, nextOrderId: 1 };
  try {
    const saved = JSON.parse(readFileSync(localDataPath, 'utf8')) as Partial<{ listings: Listing[]; orders: Order[]; nextId: number; nextOrderId: number }>;
    const listings = Array.isArray(saved.listings) ? saved.listings : [];
    const orders = Array.isArray(saved.orders) ? saved.orders : [];
    return { listings, orders, nextId: Math.max(Number(saved.nextId) || 1, ...listings.map(row => Number(row.id) + 1)), nextOrderId: Math.max(Number(saved.nextOrderId) || 1, ...orders.map(row => Number(row.id) + 1)) };
  } catch (error) { console.warn('Could not read local PokéSell data file', error); return { listings: [], orders: [], nextId: 1, nextOrderId: 1 }; }
}
const localState = loadLocalState();
const memory = localState.listings;
const memoryOrders = localState.orders;
let nextId = localState.nextId;
let nextOrderId = localState.nextOrderId;
function persistLocalState() {
  if (pool) return;
  mkdirSync(path.dirname(localDataPath), { recursive: true });
  writeFileSync(localDataPath, JSON.stringify({ listings: memory, orders: memoryOrders, nextId, nextOrderId }, null, 2));
}

function normalizedLabel(value: unknown) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
}
function normalizeCardCategory(value: unknown) {
  const label = normalizedLabel(value);
  if (label.includes('pokemon')) return 'Pokemon';
  if (label.startsWith('ener')) return 'Energy';
  if (['trainer', 'treinador', 'dresseur', 'entrenador', 'allenatore', 'trener', 'treener'].includes(label)) return 'Trainer';
  return '';
}
function normalizeEnergyType(value: unknown) {
  const label = normalizedLabel(value);
  if (label.includes('special') || label.includes('especial')) return 'Special';
  if (label.includes('normal')) return 'Normal';
  return '';
}

function sign(value: string) { return createHmac('sha256', sessionSecret).update(value).digest('hex'); }
function adminAuthenticated(req: Request) {
  const token = (req.headers.cookie || '').split(';').map(part => part.trim()).find(part => part.startsWith('pokesell_admin='))?.slice('pokesell_admin='.length);
  if (!token) return false;
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return false;
  try { return timingSafeEqual(Buffer.from(signature), Buffer.from(sign(payload))) && Number(payload) > Date.now(); } catch { return false; }
}
function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!adminPassword) return res.status(503).json({ error: 'Configure ADMIN_PASSWORD para ativar as ações administrativas.' });
  if (!adminAuthenticated(req)) return res.status(401).json({ error: 'Faça login para administrar o estoque.' });
  next();
}
async function init() {
  if (!pool) return;
  await pool.query(`CREATE TABLE IF NOT EXISTS pokemon_listings (
    id BIGSERIAL PRIMARY KEY, card_id TEXT NOT NULL, name TEXT NOT NULL,
    set_name TEXT NOT NULL DEFAULT '', set_id TEXT NOT NULL DEFAULT '', local_id TEXT NOT NULL DEFAULT '', set_card_count INTEGER, set_card_count_official BOOLEAN NOT NULL DEFAULT false, variant TEXT,
    image_url TEXT, rarity TEXT, category TEXT, energy_type TEXT, trainer_type TEXT, language TEXT NOT NULL DEFAULT 'pt', price_cents INTEGER NOT NULL CHECK(price_cents >= 0),
    quantity INTEGER NOT NULL DEFAULT 1 CHECK(quantity >= 0), condition TEXT NOT NULL DEFAULT 'Near Mint (NM)',
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','sold','draft')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  await pool.query("ALTER TABLE pokemon_listings ADD COLUMN IF NOT EXISTS language TEXT NOT NULL DEFAULT 'pt'");
  await pool.query("ALTER TABLE pokemon_listings ADD COLUMN IF NOT EXISTS set_card_count INTEGER");
  await pool.query('ALTER TABLE pokemon_listings ADD COLUMN IF NOT EXISTS set_card_count_official BOOLEAN NOT NULL DEFAULT false');
  await pool.query('ALTER TABLE pokemon_listings ADD COLUMN IF NOT EXISTS variant TEXT');
  await pool.query("ALTER TABLE pokemon_listings ADD COLUMN IF NOT EXISTS category TEXT");
  await pool.query("ALTER TABLE pokemon_listings ADD COLUMN IF NOT EXISTS energy_type TEXT");
  await pool.query("ALTER TABLE pokemon_listings ADD COLUMN IF NOT EXISTS trainer_type TEXT");
  await pool.query("ALTER TABLE pokemon_listings ALTER COLUMN language SET DEFAULT 'pt'");
  await pool.query("UPDATE pokemon_listings SET language='pt' WHERE language='pt-br'");
  await pool.query(`UPDATE pokemon_listings SET condition = CASE LOWER(TRIM(condition))
    WHEN 'near mint' THEN 'Near Mint (NM)' WHEN 'near mint (nm)' THEN 'Near Mint (NM)' WHEN 'quase nova' THEN 'Near Mint (NM)' WHEN 'quase nova (nm)' THEN 'Near Mint (NM)'
    WHEN 'lightly played' THEN 'Slightly Played (SP)' WHEN 'lightly played (lp)' THEN 'Slightly Played (SP)' WHEN 'slightly played' THEN 'Slightly Played (SP)' WHEN 'slightly played (sp)' THEN 'Slightly Played (SP)' WHEN 'pouco usada' THEN 'Slightly Played (SP)' WHEN 'levemente jogada' THEN 'Slightly Played (SP)'
    WHEN 'moderately played' THEN 'Moderately Played (MP)' WHEN 'moderately played (mp)' THEN 'Moderately Played (MP)' WHEN 'moderadamente usada' THEN 'Moderately Played (MP)' WHEN 'moderadamente jogada' THEN 'Moderately Played (MP)'
    WHEN 'heavily played' THEN 'Heavily Played (HP)' WHEN 'heavily played (hp)' THEN 'Heavily Played (HP)' WHEN 'muito usada' THEN 'Heavily Played (HP)' WHEN 'muito jogada' THEN 'Heavily Played (HP)'
    WHEN 'damaged' THEN 'Damaged (D)' WHEN 'damaged (dmg)' THEN 'Damaged (D)' WHEN 'damaged (d)' THEN 'Damaged (D)' WHEN 'danificada' THEN 'Damaged (D)'
    ELSE condition END`);
  await pool.query(`CREATE TABLE IF NOT EXISTS pokemon_orders (
    id BIGSERIAL PRIMARY KEY, buyer_name TEXT NOT NULL, buyer_phone TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','delivered')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), delivered_at TIMESTAMPTZ
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS pokemon_order_items (
    id BIGSERIAL PRIMARY KEY, order_id BIGINT NOT NULL REFERENCES pokemon_orders(id) ON DELETE CASCADE,
    listing_id BIGINT REFERENCES pokemon_listings(id) ON DELETE SET NULL, card_id TEXT NOT NULL,
    name TEXT NOT NULL, set_name TEXT NOT NULL DEFAULT '', local_id TEXT NOT NULL DEFAULT '', set_card_count INTEGER, variant TEXT, image_url TEXT, condition TEXT,
    language TEXT NOT NULL DEFAULT 'pt', unit_price_cents INTEGER NOT NULL, quantity INTEGER NOT NULL CHECK(quantity > 0)
  )`);
  await pool.query('ALTER TABLE pokemon_order_items ADD COLUMN IF NOT EXISTS image_url TEXT');
  await pool.query('ALTER TABLE pokemon_order_items ADD COLUMN IF NOT EXISTS set_card_count INTEGER');
  await pool.query('ALTER TABLE pokemon_order_items ADD COLUMN IF NOT EXISTS variant TEXT');
  await pool.query('ALTER TABLE pokemon_order_items ADD COLUMN IF NOT EXISTS condition TEXT');
  await pool.query('UPDATE pokemon_order_items item SET set_card_count=listing.set_card_count,condition=listing.condition FROM pokemon_listings listing WHERE item.listing_id=listing.id AND (item.set_card_count IS NULL OR item.condition IS NULL)');
  await pool.query("UPDATE pokemon_order_items SET language='pt' WHERE language='pt-br'");
}
async function listings(activeOnly = false): Promise<Listing[]> {
  if (pool) return (await pool.query(`SELECT * FROM pokemon_listings ${activeOnly ? "WHERE status='active' AND quantity>0" : ''} ORDER BY created_at DESC`)).rows;
  return activeOnly ? memory.filter(row => row.status === 'active' && row.quantity > 0) : memory;
}

app.get('/api/health', (_req, res) => res.json({ ok: true, variant }));
app.get('/api/store/listings', async (_req, res) => {
  try { res.json(await listings(true)); } catch { res.status(500).json({ error: 'Não foi possível carregar as cartas.' }); }
});
app.get('/api/store/config', (_req, res) => res.json({ whatsappNumber: process.env.STORE_WHATSAPP_NUMBER || '' }));
app.post('/api/admin/login', (req, res) => {
  if (!adminPassword) return res.status(503).json({ error: 'A senha de administração não foi configurada.' });
  if (req.body?.password !== adminPassword) return res.status(401).json({ error: 'A senha informada não confere.' });
  const expiry = String(Date.now() + 1000 * 60 * 60 * 24 * 14);
  res.setHeader('Set-Cookie', `pokesell_admin=${expiry}.${sign(expiry)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=1209600${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`);
  res.json({ ok: true });
});
app.post('/api/admin/logout', (_req, res) => { res.setHeader('Set-Cookie', 'pokesell_admin=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0'); res.status(204).end(); });
app.get('/api/admin/session', requireAdmin, (_req, res) => res.json({ authenticated: true }));
app.get('/api/admin/listings', requireAdmin, async (_req, res) => {
  try { res.json(await listings()); } catch { res.status(500).json({ error: 'Não foi possível carregar o estoque.' }); }
});
app.get('/api/admin/orders', requireAdmin, async (_req, res) => {
  try {
    if (!pool) return res.json(memoryOrders);
    const orders = (await pool.query('SELECT id,buyer_name,buyer_phone,status,created_at,delivered_at FROM pokemon_orders ORDER BY created_at DESC')).rows;
    const items = (await pool.query('SELECT order_id,listing_id,card_id,name,set_name,local_id,set_card_count,variant,condition,image_url,language,unit_price_cents,quantity FROM pokemon_order_items ORDER BY id')).rows;
    res.json(orders.map(order => ({ ...order, items: items.filter(item => Number(item.order_id) === Number(order.id)) })));
  } catch { res.status(500).json({ error: 'Não foi possível carregar os pedidos.' }); }
});
app.post('/api/admin/orders', requireAdmin, async (req, res) => {
  const buyerName = String(req.body?.buyerName || '').trim();
  const buyerPhone = String(req.body?.buyerPhone || '').trim();
  const rawItems = req.body?.items;
  if (buyerName.length < 2 || buyerPhone.replace(/\D/g, '').length < 8 || !Array.isArray(rawItems) || rawItems.length < 1) return res.status(400).json({ error: 'Informe o nome, telefone e pelo menos uma carta.' });
  const quantities = new Map<number, number>();
  for (const item of rawItems) {
    const id = Number(item?.listingId); const quantity = Number(item?.quantity);
    if (!Number.isInteger(id) || id < 1 || !Number.isInteger(quantity) || quantity < 1) return res.status(400).json({ error: 'Há uma carta ou quantidade inválida no pedido.' });
    quantities.set(id, (quantities.get(id) || 0) + quantity);
  }
  try {
    if (!pool) {
      const chosen = [...quantities].map(([id, quantity]) => ({ listing: memory.find(row => row.id === id), quantity }));
      if (chosen.some(entry => !entry.listing || entry.listing.status !== 'active' || entry.listing.quantity < entry.quantity)) return res.status(409).json({ error: 'Uma carta não está mais disponível nessa quantidade.' });
      const order: Order = { id: nextOrderId++, buyer_name: buyerName, buyer_phone: buyerPhone, status: 'pending', created_at: new Date().toISOString(), delivered_at: null, items: chosen.map(({ listing, quantity }) => ({ listing_id: listing!.id, card_id: listing!.card_id, name: listing!.name, set_name: listing!.set_name, local_id: listing!.local_id, set_card_count: listing!.set_card_count, variant: listing!.variant, condition: listing!.condition, image_url: listing!.image_url, language: listing!.language, unit_price_cents: listing!.price_cents, quantity })) };
      chosen.forEach(({ listing, quantity }) => { listing!.quantity -= quantity; if (listing!.quantity === 0) listing!.status = 'sold'; });
      memoryOrders.unshift(order); persistLocalState(); return res.status(201).json(order);
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const ids = [...quantities.keys()];
      const rows = (await client.query('SELECT * FROM pokemon_listings WHERE id=ANY($1::bigint[]) AND status=\'active\' FOR UPDATE', [ids])).rows as Listing[];
      if (rows.length !== ids.length || rows.some(row => row.quantity < quantities.get(Number(row.id))!)) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: 'Uma carta não está mais disponível nessa quantidade.' });
      }
      const created = (await client.query('INSERT INTO pokemon_orders(buyer_name,buyer_phone) VALUES($1,$2) RETURNING id,buyer_name,buyer_phone,status,created_at,delivered_at', [buyerName, buyerPhone])).rows[0];
      const orderItems: OrderItem[] = [];
      for (const listing of rows) {
        const quantity = quantities.get(Number(listing.id))!;
        await client.query('INSERT INTO pokemon_order_items(order_id,listing_id,card_id,name,set_name,local_id,set_card_count,variant,condition,image_url,language,unit_price_cents,quantity) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)', [created.id, listing.id, listing.card_id, listing.name, listing.set_name, listing.local_id, listing.set_card_count, listing.variant, listing.condition, listing.image_url, listing.language, listing.price_cents, quantity]);
        await client.query("UPDATE pokemon_listings SET quantity=quantity-$2,status=CASE WHEN quantity-$2=0 THEN 'sold' ELSE status END,updated_at=NOW() WHERE id=$1", [listing.id, quantity]);
        orderItems.push({ listing_id: Number(listing.id), card_id: listing.card_id, name: listing.name, set_name: listing.set_name, local_id: listing.local_id, set_card_count: listing.set_card_count, variant: listing.variant, condition: listing.condition, image_url: listing.image_url, language: listing.language, unit_price_cents: listing.price_cents, quantity });
      }
      await client.query('COMMIT');
      res.status(201).json({ ...created, items: orderItems });
    } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
    finally { client.release(); }
  } catch (error) { console.error(error); res.status(500).json({ error: 'Não foi possível criar o pedido.' }); }
});
app.patch('/api/admin/orders/:id', requireAdmin, async (req, res) => {
  if (req.body?.status !== 'delivered') return res.status(400).json({ error: 'Status de pedido inválido.' });
  try {
    if (!pool) {
      const order = memoryOrders.find(row => row.id === Number(req.params.id));
      if (!order) return res.status(404).json({ error: 'Pedido não encontrado.' });
      order.status = 'delivered'; order.delivered_at = new Date().toISOString(); persistLocalState(); return res.json(order);
    }
    const result = await pool.query("UPDATE pokemon_orders SET status='delivered',delivered_at=NOW() WHERE id=$1 RETURNING id,buyer_name,buyer_phone,status,created_at,delivered_at", [Number(req.params.id)]);
    if (!result.rowCount) return res.status(404).json({ error: 'Pedido não encontrado.' });
    const items = await pool.query('SELECT listing_id,card_id,name,set_name,local_id,set_card_count,variant,condition,image_url,language,unit_price_cents,quantity FROM pokemon_order_items WHERE order_id=$1 ORDER BY id', [Number(req.params.id)]);
    res.json({ ...result.rows[0], items: items.rows });
  } catch { res.status(500).json({ error: 'Não foi possível atualizar o pedido.' }); }
});
app.delete('/api/admin/orders/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Pedido inválido.' });
  try {
    if (!pool) {
      const index = memoryOrders.findIndex(order => order.id === id);
      if (index < 0) return res.status(404).json({ error: 'Pedido não encontrado.' });
      const [order] = memoryOrders.splice(index, 1);
      if (order.status === 'pending') for (const item of order.items) {
        const listing = memory.find(row => row.id === item.listing_id);
        if (listing) { listing.quantity += item.quantity; listing.status = 'active'; }
      }
      persistLocalState(); return res.status(204).end();
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query('SELECT status FROM pokemon_orders WHERE id=$1 FOR UPDATE', [id]);
      if (!result.rowCount) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Pedido não encontrado.' }); }
      if (result.rows[0].status === 'pending') {
        const items = await client.query('SELECT listing_id,quantity FROM pokemon_order_items WHERE order_id=$1 AND listing_id IS NOT NULL', [id]);
        for (const item of items.rows) await client.query("UPDATE pokemon_listings SET quantity=quantity+$2,status='active',updated_at=NOW() WHERE id=$1", [item.listing_id, item.quantity]);
      }
      await client.query('DELETE FROM pokemon_orders WHERE id=$1', [id]);
      await client.query('COMMIT');
      res.status(204).end();
    } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
    finally { client.release(); }
  } catch (error) { console.error(error); res.status(500).json({ error: 'Não foi possível excluir o pedido.' }); }
});
app.get('/api/cards/search', async (req, res) => {
  const q = String(req.query.q || '').trim();
  const language = String(req.query.language || 'pt') as SupportedLanguages;
  if (q.length < 2) return res.json([]);
  if (!supportedLanguages.has(language)) return res.status(400).json({ error: 'Selecione um idioma válido.' });
  try {
    const tcgdex = new TCGdex(language);
    const matches = await tcgdex.card.list(Query.create().contains('name', q));
    const full = await Promise.all(matches.slice(0, 18).map(async item => {
      try {
        const card = await tcgdex.card.get(item.id);
        if (!card) return null;
        const set = await card.getSet();
        const variantNames: Record<string, string> = { normal: 'Normal', holo: 'Holo', reverse: 'Holo reverso', firstEdition: '1ª edição', wPromo: 'Promoção W' };
        const detailedVariants = (card.variantsDetailed || []).map((variant, index) => {
          const parts = [variantNames[variant.type] || variant.type];
          if (variant.subtype) parts.push(variant.subtype.split('-').map(word => word[0]?.toUpperCase() + word.slice(1)).join(' '));
          if (variant.stamp?.length) parts.push(variant.stamp.map(stamp => stamp.split('-').map(word => word[0]?.toUpperCase() + word.slice(1)).join(' ')).join(', '));
          if (variant.size && variant.size !== 'standard') parts.push(variant.size.toUpperCase());
          if (variant.foil) parts.push(variant.foil);
          return { id: variant.variantId || `${variant.type}-${index}`, label: parts.join(' · ') };
        });
        const legacyVariants = Object.entries(card.variants || {}).filter(([, available]) => available).map(([type]) => ({ id: type, label: variantNames[type] || type }));
        const variants = detailedVariants.length ? detailedVariants : legacyVariants.length ? legacyVariants : [{ id: 'default', label: 'Padrão' }];
        return { id: card.id, name: card.name, localId: card.localId, setId: set.id, setName: set.name, setCardCount: set.cardCount.official || null, variants, rarity: card.rarity || '', category: normalizeCardCategory(card.category), energyType: normalizeEnergyType(card.energyType), trainerType: card.trainerType || '', imageUrl: card.getImageURL('high', 'webp') || card.getImageURL('high', 'png') || card.getImageURL('low', 'webp') || card.getImageURL('low', 'png') || null };
      } catch { return null; }
    }));
    res.json(full.filter(Boolean));
  } catch (error) { console.error(error); res.status(502).json({ error: 'A busca de cartas está indisponível agora.' }); }
});
app.post('/api/admin/listings', requireAdmin, async (req, res) => {
  const b = req.body || {};
  const category = b.trainerType ? 'Trainer' : b.energyType ? 'Energy' : normalizeCardCategory(b.category);
  const energyType = normalizeEnergyType(b.energyType);
  if (!b.cardId || !b.name || !['Pokemon', 'Energy', 'Trainer'].includes(category) || (category === 'Energy' && !['Normal', 'Special'].includes(energyType)) || (category === 'Trainer' && !b.trainerType) || !supportedLanguages.has(b.language) || !Number.isInteger(Number(b.priceCents)) || Number(b.priceCents) < 0 || !Number.isInteger(Number(b.quantity)) || Number(b.quantity) < 1) return res.status(400).json({ error: 'Carta, idioma, preço e quantidade são obrigatórios.' });
  try {
    if (pool) {
      const result = await pool.query('INSERT INTO pokemon_listings(card_id,name,set_name,set_id,local_id,set_card_count,set_card_count_official,variant,image_url,rarity,category,energy_type,trainer_type,language,price_cents,quantity,condition) VALUES($1,$2,$3,$4,$5,$6,true,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING *', [b.cardId, b.name, b.setName || '', b.setId || '', b.localId || '', Number(b.setCardCount) || null, b.variant || null, b.imageUrl || null, b.rarity || null, category, energyType || null, b.trainerType || null, b.language, Number(b.priceCents), Number(b.quantity), b.condition || 'Near Mint (NM)']);
      res.status(201).json(result.rows[0]);
    } else {
      const row: Listing = { id: nextId++, card_id: b.cardId, name: b.name, set_name: b.setName || '', set_id: b.setId || '', local_id: b.localId || '', set_card_count: Number(b.setCardCount) || null, set_card_count_official: true, image_url: b.imageUrl || null, variant: b.variant || null, rarity: b.rarity || null, category, energy_type: energyType || null, trainer_type: b.trainerType || null, language: b.language, price_cents: Number(b.priceCents), quantity: Number(b.quantity), condition: b.condition || 'Near Mint (NM)', status: 'active', created_at: new Date().toISOString() };
      memory.unshift(row); persistLocalState(); res.status(201).json(row);
    }
  } catch { res.status(500).json({ error: 'Não foi possível salvar o anúncio.' }); }
});
app.patch('/api/admin/listings/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params.id); const { status, quantity, priceCents } = req.body || {};
  if ((status && !['active', 'sold', 'draft'].includes(status)) || (quantity !== undefined && (!Number.isInteger(Number(quantity)) || Number(quantity) < 0)) || (priceCents !== undefined && (!Number.isInteger(Number(priceCents)) || Number(priceCents) < 0))) return res.status(400).json({ error: 'Atualização de anúncio inválida.' });
  try {
    if (pool) {
      const result = await pool.query('UPDATE pokemon_listings SET status=COALESCE($2,status),quantity=COALESCE($3,quantity),price_cents=COALESCE($4,price_cents),updated_at=NOW() WHERE id=$1 RETURNING *', [id, status || null, quantity === undefined ? null : Number(quantity), priceCents === undefined ? null : Number(priceCents)]);
      if (!result.rowCount) return res.status(404).json({ error: 'Anúncio não encontrado.' });
      res.json(result.rows[0]);
    } else {
      const row = memory.find(item => item.id === id);
      if (!row) return res.status(404).json({ error: 'Anúncio não encontrado.' });
      if (status) row.status = status;
      if (quantity !== undefined) row.quantity = Number(quantity);
      if (priceCents !== undefined) row.price_cents = Number(priceCents);
      persistLocalState(); res.json(row);
    }
  } catch { res.status(500).json({ error: 'Não foi possível atualizar o anúncio.' }); }
});
app.delete('/api/admin/listings/:id', requireAdmin, async (req, res) => {
  try {
    if (pool) await pool.query('DELETE FROM pokemon_listings WHERE id=$1', [Number(req.params.id)]);
    else { const index = memory.findIndex(item => item.id === Number(req.params.id)); if (index >= 0) { memory.splice(index, 1); persistLocalState(); } }
    res.status(204).end();
  } catch { res.status(500).json({ error: 'Não foi possível remover o anúncio.' }); }
});


async function backfillMissingCardTypes() {
  const rows = pool
    ? (await pool.query("SELECT id,card_id,language,image_url,category,set_card_count FROM pokemon_listings WHERE set_card_count_official=false OR category IS NULL OR set_card_count IS NULL OR image_url IS NULL OR image_url LIKE '%/low.%'")).rows as (Listing & { language: SupportedLanguages })[]
    : memory.filter(row => !row.set_card_count_official || !row.category || !row.set_card_count || !row.image_url || row.image_url.includes('/low.')) as (Listing & { language: SupportedLanguages })[];
  let cursor = 0;
  const workers = Array.from({ length: Math.min(4, rows.length) }, async () => {
    while (cursor < rows.length) {
      const row = rows[cursor++];
      try {
        const card = await new TCGdex(row.language).card.get(row.card_id);
        if (!card) continue;
        const set = await card.getSet();
        const category = normalizeCardCategory(card.category) || row.category;
        const energyType = normalizeEnergyType(card.energyType) || row.energy_type;
        const trainerType = card.trainerType || row.trainer_type;
        const setCardCount = set.cardCount.official || null;
        const imageUrl = card.getImageURL('high', 'webp') || card.getImageURL('high', 'png') || card.getImageURL('low', 'webp') || card.getImageURL('low', 'png') || row.image_url;
        if (pool) {
          await pool.query('UPDATE pokemon_listings SET category=$2,energy_type=$3,trainer_type=$4,set_card_count=$5,set_card_count_official=true,image_url=$6 WHERE id=$1', [row.id, category || null, energyType || null, trainerType || null, setCardCount, imageUrl || null]);
          await pool.query('UPDATE pokemon_order_items SET set_card_count=$2 WHERE listing_id=$1', [row.id, setCardCount]);
        } else {
          Object.assign(row, { category: category || null, energy_type: energyType || null, trainer_type: trainerType || null, set_card_count: setCardCount, set_card_count_official: true, image_url: imageUrl || null });
          for (const order of memoryOrders) for (const item of order.items) if (item.listing_id === row.id) { item.set_card_count = row.set_card_count; item.condition ||= row.condition; }
          persistLocalState();
        }
      } catch (error) { console.warn(`Could not refresh metadata for listing ${row.id}`, error); }
    }
  });
  await Promise.all(workers);
}

const dist = path.resolve(process.cwd(), 'dist');
app.get('/', (_req, res) => res.sendFile(path.join(dist, variant === 'storefront' ? 'shop.html' : 'index.html')));
app.use(express.static(dist));
app.get('*', (_req, res) => res.sendFile(path.join(dist, variant === 'storefront' ? 'shop.html' : 'index.html')));
init().then(() => { app.listen(port, '0.0.0.0', () => console.log(`PokéSell ${variant} listening on ${port}`)); void backfillMissingCardTypes().catch(error => console.warn('Could not backfill card types', error)); }).catch(error => { console.error('Database initialization failed', error); process.exit(1); });
