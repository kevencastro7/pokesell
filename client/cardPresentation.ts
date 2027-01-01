const flags: Record<string, { flag: string; name: string }> = {
  pt: { flag: '🇧🇷', name: 'Português' }, en: { flag: '🇺🇸', name: 'English' }, ja: { flag: '🇯🇵', name: 'Japonês' },
  es: { flag: '🇪🇸', name: 'Espanhol' }, 'es-mx': { flag: '🇲🇽', name: 'Espanhol (México)' }, fr: { flag: '🇫🇷', name: 'Francês' },
  de: { flag: '🇩🇪', name: 'Alemão' }, it: { flag: '🇮🇹', name: 'Italiano' }, ko: { flag: '🇰🇷', name: 'Coreano' },
  'zh-tw': { flag: '🇹🇼', name: 'Chinês tradicional' }, 'zh-cn': { flag: '🇨🇳', name: 'Chinês simplificado' },
  nl: { flag: '🇳🇱', name: 'Holandês' }, pl: { flag: '🇵🇱', name: 'Polonês' }, ru: { flag: '🇷🇺', name: 'Russo' },
  id: { flag: '🇮🇩', name: 'Indonésio' }, th: { flag: '🇹🇭', name: 'Tailandês' },
};

export function languageFlag(language: string | null | undefined) {
  return flags[(language || '').toLowerCase()]?.flag || '🌐';
}

export function languageName(language: string | null | undefined) {
  return flags[(language || '').toLowerCase()]?.name || 'Idioma não informado';
}

export function conditionCode(condition: string | null | undefined) {
  const match = (condition || '').match(/\(([A-Z]+)\)/i);
  if (match) return match[1].toUpperCase();
  const normalized = (condition || '').trim().toLowerCase();
  if (normalized.includes('near mint') || normalized.includes('quase nova')) return 'NM';
  if (normalized.includes('slightly played') || normalized.includes('lightly played') || normalized.includes('pouco usada')) return 'SP';
  if (normalized.includes('moderately played') || normalized.includes('moderadamente')) return 'MP';
  if (normalized.includes('heavily played') || normalized.includes('muito usada')) return 'HP';
  if (normalized.includes('damaged') || normalized.includes('danificada')) return 'D';
  return condition || '—';
}

export function cardNumber(localId: string | number, setCardCount: number | null | undefined) {
  return `${localId}${setCardCount ? `/${setCardCount}` : ''}`;
}

export function cardTitleFontSize(name: string, localId: string | number, setCardCount: number | null | undefined, baseSize = 15, targetChars = 20, minSize = 8) {
  const length = `${name} (${cardNumber(localId, setCardCount)})`.length;
  const twoLineCapacity = targetChars * 2;
  return Math.max(minSize, Math.min(baseSize, baseSize * twoLineCapacity / length));
}
