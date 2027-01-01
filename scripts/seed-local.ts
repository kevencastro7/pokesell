import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import TCGdex from '@tcgdex/sdk';

if (process.env.DATABASE_URL) {
  throw new Error('This script only seeds local JSON data. Unset DATABASE_URL before running it.');
}

const dataPath = path.resolve(process.cwd(), 'data', 'pokesell-local.json');
type LocalListing = {
  id: number;
  card_id: string;
  name: string;
  set_name: string;
  set_id: string;
  local_id: string;
  set_card_count: number | null;
  set_card_count_official: boolean;
  image_url: string | null;
  rarity: string | null;
  category: string | null;
  energy_type: string | null;
  trainer_type: string | null;
  language: string;
  price_cents: number;
  quantity: number;
  condition: string;
  status: string;
  created_at: string;
};
type LocalState = { listings: LocalListing[]; orders: unknown[]; nextId: number; nextOrderId: number };

const state: LocalState = existsSync(dataPath)
  ? JSON.parse(readFileSync(dataPath, 'utf8'))
  : { listings: [], orders: [], nextId: 1, nextOrderId: 1 };
state.listings ||= [];
state.orders ||= [];
state.nextId = Math.max(Number(state.nextId) || 1, ...state.listings.map(listing => Number(listing.id) + 1));

const tcgdex = new TCGdex('pt');
const conditions = ['Near Mint (NM)', 'Slightly Played (SP)', 'Moderately Played (MP)', 'Heavily Played (HP)', 'Damaged (D)'];
const randomInt = (min: number, max: number) => Math.floor(Math.random() * (max - min + 1)) + min;
const normalizeLabel = (value: string | undefined) => (value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const categoryName = (value: string | undefined) => {
  const label = normalizeLabel(value);
  if (label.includes('pokemon')) return 'Pokemon';
  if (label.includes('energia') || label.includes('energy')) return 'Energy';
  if (label.includes('treinador') || label.includes('trainer')) return 'Trainer';
  return null;
};
const alreadyListed = new Set(state.listings.map(listing => listing.card_id));
const seeded: LocalListing[] = [];

async function main() {
  const cards = await tcgdex.card.list();
  const candidates = cards.filter(card => !alreadyListed.has(card.id));
  for (let index = candidates.length - 1; index > 0; index--) {
    const other = randomInt(0, index);
    [candidates[index], candidates[other]] = [candidates[other], candidates[index]];
  }
  let cursor = 0;
  const worker = async () => {
    while (seeded.length < 40 && cursor < candidates.length) {
      const resume = candidates[cursor++];
      try {
        const card = await tcgdex.card.get(resume.id);
        if (!card || alreadyListed.has(card.id)) continue;
        const set = await card.getSet();
        const imageUrl = card.getImageURL('high', 'webp') || card.getImageURL('high', 'png') || card.getImageURL('low', 'webp') || card.getImageURL('low', 'png') || null;
        const category = categoryName(card.category);
        const row: LocalListing = {
          id: state.nextId++,
          card_id: card.id,
          name: card.name,
          set_name: set.name,
          set_id: set.id,
          local_id: card.localId,
          set_card_count: set.cardCount.official || null,
          set_card_count_official: true,
          image_url: imageUrl,
          rarity: card.rarity || null,
          category,
          energy_type: category === 'Energy' ? (card.energyType === 'Special' ? 'Special' : 'Normal') : null,
          trainer_type: category === 'Trainer' ? card.trainerType || 'Treinador' : null,
          language: 'pt',
          price_cents: randomInt(100, 25000),
          quantity: randomInt(1, 8),
          condition: conditions[randomInt(0, conditions.length - 1)],
          status: 'active',
          created_at: new Date().toISOString(),
        };
        seeded.push(row);
        alreadyListed.add(card.id);
      } catch (error) {
        console.warn(`Could not fetch TCGdex card ${resume.id}.`, error);
      }
    }
  };
  await Promise.all(Array.from({ length: 5 }, () => worker()));

  if (seeded.length < 40) throw new Error(`TCGdex returned only ${seeded.length} unique cards; local data was not changed.`);
  const selected = seeded.slice(0, 40);
  state.listings.unshift(...selected);
  mkdirSync(path.dirname(dataPath), { recursive: true });
  writeFileSync(dataPath, JSON.stringify(state, null, 2));
  console.log(`Added ${selected.length} random Portuguese cards with quantities 1–8 to ${dataPath}.`);
}

main().catch(error => { console.error(error); process.exitCode = 1; });
