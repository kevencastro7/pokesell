import { jsPDF } from 'jspdf';
import { cardNumber, conditionCode } from './cardPresentation';

type ExportListing = {
  name: string;
  set_name: string;
  local_id: string;
  set_card_count: number | null;
  condition: string;
  image_url: string | null;
  price_cents: number;
  quantity: number;
  language: string;
};

const PAGE_WIDTH = 1920;
const PAGE_HEIGHT = 1080;
const PER_PAGE = 8;
const money = (cents: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
const languageInfo: Record<string, { label: string; flag: string }> = {
  pt: { label: 'PORTUGUÊS', flag: '🇧🇷' }, en: { label: 'ENGLISH', flag: '🇺🇸' }, ja: { label: 'JAPONÊS', flag: '🇯🇵' },
  es: { label: 'ESPANHOL', flag: '🇪🇸' }, 'es-mx': { label: 'ESPANHOL', flag: '🇲🇽' }, fr: { label: 'FRANCÊS', flag: '🇫🇷' },
  de: { label: 'ALEMÃO', flag: '🇩🇪' }, it: { label: 'ITALIANO', flag: '🇮🇹' }, ko: { label: 'COREANO', flag: '🇰🇷' },
  'zh-tw': { label: 'CHINÊS (TRADICIONAL)', flag: '🇹🇼' }, 'zh-cn': { label: 'CHINÊS (SIMPLIFICADO)', flag: '🇨🇳' },
  nl: { label: 'HOLANDÊS', flag: '🇳🇱' }, pl: { label: 'POLONÊS', flag: '🇵🇱' }, ru: { label: 'RUSSO', flag: '🇷🇺' },
  id: { label: 'INDONÉSIO', flag: '🇮🇩' }, th: { label: 'TAILANDÊS', flag: '🇹🇭' },
};

async function loadCardImage(url: string | null): Promise<HTMLImageElement | null> {
  if (!url) return null;
  return new Promise(resolve => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = url;
  });
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
}

async function renderPage(items: ExportListing[], pageIndex: number, pageCount: number): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = PAGE_WIDTH;
  canvas.height = PAGE_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Não foi possível preparar a imagem.');

  ctx.fillStyle = '#f7f5f0';
  ctx.fillRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);
  ctx.fillStyle = '#828477';
  ctx.textAlign = 'right';
  ctx.font = '600 18px "DM Sans", sans-serif';
  ctx.fillText(`${pageIndex + 1} / ${pageCount}`, PAGE_WIDTH - 72, 82);
  ctx.textAlign = 'left';

  const marginX = 48;
  const marginY = 100;
  const gapX = 16;
  const gapY = 20;
  const cellWidth = (PAGE_WIDTH - marginX * 2 - gapX * 3) / 4;
  const cellHeight = (PAGE_HEIGHT - marginY - 54 - gapY) / 2;
  const imageHeight = 340;

  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    const col = index % 4;
    const row = Math.floor(index / 4);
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

    ctx.fillStyle = '#272920';
    ctx.font = '600 13px "DM Sans", sans-serif';
    const setName = item.set_name.length > 42 ? `${item.set_name.slice(0, 41)}…` : item.set_name;
    ctx.fillStyle = '#828477';
    ctx.fillText(setName, x + 14, y + 367, cellWidth - 28);
    ctx.fillStyle = '#272920';
    ctx.font = '700 21px Manrope, sans-serif';
    const language = languageInfo[item.language] || { label: item.language.toUpperCase(), flag: '🌐' };
    const fullName = `${item.name} (${cardNumber(item.local_id, item.set_card_count)})`;
    const name = fullName.length > 32 ? `${fullName.slice(0, 31)}…` : fullName;
    ctx.fillText(name, x + 14, y + 392, cellWidth - 112);
    const condition = conditionCode(item.condition);
    ctx.fillStyle = '#e6f2ef';
    roundedRect(ctx, x + cellWidth - 82, y + 376, 42, 22, 11);
    ctx.fill();
    ctx.fillStyle = '#24695f';
    ctx.font = '700 12px "DM Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(condition, x + cellWidth - 61, y + 391);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#828477';
    ctx.font = '600 15px "Apple Color Emoji", "Noto Color Emoji", sans-serif';
    ctx.fillText(language.flag, x + cellWidth - 32, y + 394);
    ctx.fillStyle = '#647957';
    ctx.font = '700 22px "DM Sans", sans-serif';
    ctx.fillText(money(item.price_cents), x + 20, y + 418);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#828477';
    ctx.font = '600 16px "DM Sans", sans-serif';
    ctx.fillText(`Quantidade: ${item.quantity}`, x + cellWidth - 14, y + 417);
    ctx.textAlign = 'left';

  }
  return canvas.toDataURL('image/jpeg', 0.94);
}

async function makePages(items: ExportListing[]): Promise<string[]> {
  const pageCount = Math.ceil(items.length / PER_PAGE);
  const pages: string[] = [];
  for (let index = 0; index < pageCount; index++) {
    pages.push(await renderPage(items.slice(index * PER_PAGE, (index + 1) * PER_PAGE), index, pageCount));
  }
  return pages;
}


export async function exportCollectionImages(items: ExportListing[]) {
  const canShareFiles = typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([''], 'teste.jpg', { type: 'image/jpeg' })] });
  const gallery = canShareFiles ? null : window.open('', '_blank');
  const pages = await makePages(items);
  if (!canShareFiles) {
    if (!gallery) throw new Error('O navegador bloqueou a galeria. Permita janelas pop-up para visualizar as imagens.');
    gallery.document.open();
    gallery.document.write(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Imagens da coleção PokéSell</title><style>body{margin:0;padding:24px;background:#f7f5f0;font:16px system-ui;color:#272920}main{max-width:1200px;margin:auto}h1{font-size:22px}img{display:block;width:100%;height:auto;margin:18px 0;background:#fffefa;box-shadow:0 4px 18px #27292022}</style><main><h1>Imagens da coleção</h1>${pages.map((page, index) => `<img src="${page}" alt="Página ${index + 1}">`).join('')}</main></html>`);
    gallery.document.close();
    return;
  }
  const files = await Promise.all(pages.map(async (page, index) => {
    const blob = await (await fetch(page)).blob();
    return new File([blob], `pokesell-colecao-${String(index + 1).padStart(2, '0')}.jpg`, { type: 'image/jpeg' });
  }));
  await navigator.share({ title: 'Imagens da coleção PokéSell', files });
}

export async function exportCollectionPdf(items: ExportListing[]) {
  const canShareFiles = typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([''], 'teste.pdf', { type: 'application/pdf' })] });
  const preview = canShareFiles ? null : window.open('', '_blank');
  const pages = await makePages(items);
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'px', format: [PAGE_WIDTH, PAGE_HEIGHT], compress: true });
  pages.forEach((page, index) => {
    if (index > 0) pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT], 'landscape');
    pdf.addImage(page, 'JPEG', 0, 0, PAGE_WIDTH, PAGE_HEIGHT, undefined, 'FAST');
  });
  const blob = pdf.output('blob');
  if (!canShareFiles) {
    if (!preview) throw new Error('O navegador bloqueou a visualização do PDF. Permita janelas pop-up para abrir o arquivo.');
    const url = URL.createObjectURL(blob);
    preview.document.open();
    preview.document.write(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PDF da coleção PokéSell</title><style>html,body,iframe{width:100%;height:100%;margin:0;border:0;background:#f7f5f0}</style><iframe title="PDF da coleção" src="${url}"></iframe></html>`);
    preview.document.close();
    return;
  }
  const file = new File([blob], 'pokesell-colecao.pdf', { type: 'application/pdf' });
  await navigator.share({ title: 'Coleção PokéSell', files: [file] });
}
