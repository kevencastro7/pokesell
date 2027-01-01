import { jsPDF } from 'jspdf';
import { cardNumber, conditionCode } from './cardPresentation';

type ExportListing = {
  name: string;
  set_name: string;
  category: string | null;
  energy_type: string | null;
  trainer_type: string | null;
  local_id: string;
  set_card_count: number | null;
  variant: string | null;
  condition: string;
  image_url: string | null;
  price_cents: number;
  quantity: number;
  language: string;
};

const PAGE_WIDTH = 1080;
const PAGE_HEIGHT = 1350;
const EXPORT_COLUMNS = 4;
const EXPORT_ROWS = 4;
const PER_PAGE = EXPORT_COLUMNS * EXPORT_ROWS;
const money = (cents: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);

function cardTypeLabel(item: ExportListing) {
  if (item.category === 'Pokemon') return 'Pokémon';
  if (item.category === 'Energy') return 'Energia';
  if (item.category === 'Trainer') return 'Treinador';
  return 'Outros';
}

function groupKey(item: ExportListing) {
  if (item.category === 'Pokemon') return '01-pokemon';
  if (item.category === 'Energy') return '02-energy';
  if (item.category === 'Trainer') return '03-trainer';
  return '05-other';
}

const languageInfo: Record<string, { label: string; flag: string }> = {
  pt: { label: 'PORTUGUÊS', flag: '🇧🇷' }, en: { label: 'ENGLISH', flag: '🇺🇸' }, ja: { label: 'JAPONÊS', flag: '🇯🇵' },
  es: { label: 'ESPANHOL', flag: '🇪🇸' }, 'es-mx': { label: 'ESPANHOL', flag: '🇲🇽' }, fr: { label: 'FRANCÊS', flag: '🇫🇷' },
  de: { label: 'ALEMÃO', flag: '🇩🇪' }, it: { label: 'ITALIANO', flag: '🇮🇹' }, ko: { label: 'COREANO', flag: '🇰🇷' },
  'zh-tw': { label: 'CHINÊS (TRADICIONAL)', flag: '🇹🇼' }, 'zh-cn': { label: 'CHINÊS (SIMPLIFICADO)', flag: '🇨🇳' },
  nl: { label: 'HOLANDÊS', flag: '🇳🇱' }, pl: { label: 'POLONÊS', flag: '🇵🇱' }, ru: { label: 'RUSSO', flag: '🇷🇺' },
  id: { label: 'INDONÉSIO', flag: '🇮🇩' }, th: { label: 'TAILANDÊS', flag: '🇹🇭' },
};

async function loadCardImage(url: string | null): Promise<HTMLImageElement | null> {
  const load = (source: string) => new Promise<HTMLImageElement | null>(resolve => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = source;
  });
  return (url ? await load(url) : null) || await load('/placeholder.png');
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
}

async function renderPage(items: ExportListing[], pageIndex: number, pageCount: number, groupTitle: string): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = PAGE_WIDTH;
  canvas.height = PAGE_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Não foi possível preparar a imagem.');

  ctx.fillStyle = '#f7f5f0';
  ctx.fillRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);
  ctx.fillStyle = '#647957';
  ctx.textAlign = 'left';
  ctx.font = '700 20px Manrope, sans-serif';
  ctx.fillText(groupTitle.toLocaleUpperCase('pt-BR'), 32, 30, PAGE_WIDTH - 280);
  ctx.fillStyle = '#828477';
  ctx.textAlign = 'right';
  ctx.font = '600 18px "DM Sans", sans-serif';
  ctx.fillText(`${pageIndex + 1} / ${pageCount}`, PAGE_WIDTH - 48, 30);
  ctx.textAlign = 'left';

  const marginX = 32;
  const marginY = 40;
  const marginBottom = 32;
  const gapX = 10;
  const gapY = 10;
  const cellWidth = (PAGE_WIDTH - marginX * 2 - gapX * (EXPORT_COLUMNS - 1)) / EXPORT_COLUMNS;
  const cellHeight = (PAGE_HEIGHT - marginY - marginBottom - gapY * (EXPORT_ROWS - 1)) / EXPORT_ROWS;
  const imageHeight = 210;

  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    const col = index % EXPORT_COLUMNS;
    const row = Math.floor(index / EXPORT_COLUMNS);
    const x = marginX + col * (cellWidth + gapX);
    const y = marginY + row * (cellHeight + gapY);
    ctx.fillStyle = '#fffefa';
    roundedRect(ctx, x, y, cellWidth, cellHeight, 8);
    ctx.fill();
    ctx.strokeStyle = '#e5e2d9';
    ctx.lineWidth = 2;
    ctx.stroke();

    const image = await loadCardImage(item.image_url);
    const imageBox = { x: x + 10, y: y + 10, width: cellWidth - 20, height: imageHeight };
    ctx.fillStyle = '#f0eee6';
    roundedRect(ctx, imageBox.x, imageBox.y, imageBox.width, imageBox.height, 5);
    ctx.fill();
    if (image) {
      const scale = Math.min(imageBox.width / image.naturalWidth, imageBox.height / image.naturalHeight);
      const width = image.naturalWidth * scale;
      const height = image.naturalHeight * scale;
      ctx.drawImage(image, imageBox.x + (imageBox.width - width) / 2, imageBox.y + (imageBox.height - height) / 2, width, height);
    } else {
      ctx.fillStyle = '#828477';
      ctx.textAlign = 'center';
      ctx.font = '500 18px "DM Sans", sans-serif';
      ctx.fillText('Imagem indisponível', x + cellWidth / 2, imageBox.y + imageBox.height / 2);
      ctx.textAlign = 'left';
    }

    const language = languageInfo[item.language] || { label: item.language.toUpperCase(), flag: '🌐' };
    ctx.fillStyle = '#828477';
    ctx.font = '600 10px "DM Sans", sans-serif';
    const setAndVariant = [item.set_name, item.variant].filter(Boolean).join(' · ');
    const setName = setAndVariant.length > 43 ? `${setAndVariant.slice(0, 42)}…` : setAndVariant;
    ctx.fillText(setName, x + 10, y + 236, cellWidth - 20);

    const fullName = `${item.name} (${cardNumber(item.local_id, item.set_card_count)})`;
    const condition = conditionCode(item.condition);
    let titleSize = 14;
    const titleWidth = cellWidth - 70;
    const wrapTitle = () => {
      ctx.font = `700 ${titleSize}px Manrope, sans-serif`;
      const lines: string[] = [];
      let current = '';
      for (const word of fullName.split(/\s+/)) {
        const candidate = current ? `${current} ${word}` : word;
        if (current && ctx.measureText(candidate).width > titleWidth) { lines.push(current); current = word; }
        else current = candidate;
      }
      if (current) lines.push(current);
      return lines;
    };
    let titleLines = wrapTitle();
    while (titleLines.length > 2 && titleSize > 8) { titleSize -= 1; titleLines = wrapTitle(); }
    ctx.fillStyle = '#272920';
    ctx.font = `700 ${titleSize}px Manrope, sans-serif`;
    titleLines.slice(0, 2).forEach((line, lineIndex) => ctx.fillText(line, x + 10, y + 256 + lineIndex * (titleSize + 1)));

    ctx.fillStyle = '#e6f2ef';
    roundedRect(ctx, x + cellWidth - 50, y + 230, 36, 17, 9);
    ctx.fill();
    ctx.fillStyle = '#24695f';
    ctx.font = '700 10px "DM Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(condition, x + cellWidth - 32, y + 242);
    ctx.fillStyle = '#828477';
    ctx.font = '600 13px "Apple Color Emoji", "Noto Color Emoji", sans-serif';
    ctx.fillText(language.flag, x + cellWidth - 32, y + 265);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#647957';
    ctx.font = '700 15px "DM Sans", sans-serif';
    ctx.fillText(money(item.price_cents), x + 10, y + 290);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#828477';
    ctx.font = '600 11px "DM Sans", sans-serif';
    ctx.fillText(`Qtd: ${item.quantity}`, x + cellWidth - 10, y + 290);
    ctx.textAlign = 'left';

  }
  return canvas.toDataURL('image/jpeg', 0.94);
}

async function makePages(items: ExportListing[]): Promise<string[]> {
  const collator = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });
  const groupedItems = [...items].sort((a, b) => collator.compare(groupKey(a), groupKey(b)) || collator.compare(a.name, b.name) || collator.compare(a.set_name, b.set_name));
  const groups = new Map<string, { label: string; items: ExportListing[] }>();
  for (const item of groupedItems) {
    const key = groupKey(item);
    const group = groups.get(key) || { label: cardTypeLabel(item), items: [] };
    group.items.push(item);
    groups.set(key, group);
  }
  const pageGroups = [...groups.values()].flatMap(group => {
    const result: Array<{ label: string; items: ExportListing[] }> = [];
    for (let index = 0; index < group.items.length; index += PER_PAGE) result.push({ label: group.label, items: group.items.slice(index, index + PER_PAGE) });
    return result;
  });
  const pages: string[] = [];
  for (let index = 0; index < pageGroups.length; index++) {
    const group = pageGroups[index];
    pages.push(await renderPage(group.items, index, pageGroups.length, group.label));
  }
  return pages;
}

function downloadFile(file: File) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.style.display = 'none';
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}


export async function exportCollectionImages(items: ExportListing[]) {
  const pages = await makePages(items);
  const files = await Promise.all(pages.map(async (page, index) => {
    const blob = await (await fetch(page)).blob();
    return new File([blob], `pokesell-colecao-${String(index + 1).padStart(2, '0')}.jpg`, { type: 'image/jpeg' });
  }));
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: 'Imagens da coleção PokéSell', files });
      return;
    } catch { /* fall through to file downloads */ }
  }
  files.forEach((file, index) => window.setTimeout(() => downloadFile(file), index * 180));
}

export async function exportCollectionPdf(items: ExportListing[]) {
  const pages = await makePages(items);
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'px', format: [PAGE_WIDTH, PAGE_HEIGHT], compress: true });
  pages.forEach((page, index) => {
    if (index > 0) pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT], 'portrait');
    pdf.addImage(page, 'JPEG', 0, 0, PAGE_WIDTH, PAGE_HEIGHT, undefined, 'FAST');
  });
  const blob = pdf.output('blob');
  const file = new File([blob], 'pokesell-colecao.pdf', { type: 'application/pdf' });
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: 'Coleção PokéSell', files: [file] });
      return;
    } catch { /* fall through to file download */ }
  }
  downloadFile(file);
}
