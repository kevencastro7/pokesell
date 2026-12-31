import { jsPDF } from 'jspdf';

type ExportListing = {
  name: string;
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

  const marginX = 72;
  const marginY = 120;
  const gapX = 24;
  const gapY = 24;
  const cellWidth = (PAGE_WIDTH - marginX * 2 - gapX * 3) / 4;
  const cellHeight = (PAGE_HEIGHT - marginY - 54 - gapY) / 2;
  const imageHeight = 320;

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
    const imageBox = { x: x + 18, y: y + 18, width: cellWidth - 36, height: imageHeight };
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
    ctx.font = '700 21px Manrope, sans-serif';
    const name = item.name.length > 28 ? `${item.name.slice(0, 27)}…` : item.name;
    ctx.fillText(name, x + 20, y + 368, cellWidth - 40);
    ctx.fillStyle = '#647957';
    ctx.font = '700 20px "DM Sans", sans-serif';
    ctx.fillText(money(item.price_cents), x + 20, y + 399);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#828477';
    ctx.font = '600 17px "DM Sans", sans-serif';
    ctx.fillText(`Quantidade: ${item.quantity}`, x + cellWidth - 20, y + 398);
    ctx.textAlign = 'left';
    const language = languageInfo[item.language] || { label: item.language.toUpperCase(), flag: '🌐' };
    ctx.fillStyle = '#828477';
    ctx.font = '600 15px "DM Sans", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
    ctx.fillText(`${language.flag}  ${language.label}`, x + 20, y + 423);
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

function download(dataUrl: string, filename: string) {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export async function exportCollectionImages(items: ExportListing[]) {
  const pages = await makePages(items);
  for (let index = 0; index < pages.length; index++) {
    download(pages[index], `pokesell-colecao-${String(index + 1).padStart(2, '0')}.jpg`);
    if (index < pages.length - 1) await new Promise(resolve => setTimeout(resolve, 250));
  }
}

export async function exportCollectionPdf(items: ExportListing[]) {
  const pages = await makePages(items);
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'px', format: [PAGE_WIDTH, PAGE_HEIGHT], compress: true });
  pages.forEach((page, index) => {
    if (index > 0) pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT], 'landscape');
    pdf.addImage(page, 'JPEG', 0, 0, PAGE_WIDTH, PAGE_HEIGHT, undefined, 'FAST');
  });
  pdf.save('pokesell-colecao.pdf');
}
