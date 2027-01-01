import { useEffect, useMemo, useState } from 'react';
import { ImageViewer } from './ImageViewer';
import { CardImage } from './CardImage';
import { cardNumber, cardTitleFontSize, conditionCode, languageFlag, languageName } from './cardPresentation';

type Listing = { id: number; card_id: string; name: string; set_name: string; set_id: string; local_id: string; set_card_count: number | null; variant: string | null; image_url: string | null; rarity: string | null; category: string | null; energy_type: string | null; trainer_type: string | null; language: string; price_cents: number; quantity: number; condition: string; status: string };
type CartItem = { listing: Listing; quantity: number };
const money = (cents: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
function loadCart(): CartItem[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem('pokesell-cart-v1') || '[]');
    if (!Array.isArray(saved)) return [];
    return saved.filter((item): item is CartItem => item && item.listing && Number.isInteger(item.listing.id) && Number.isInteger(item.quantity) && item.quantity > 0);
  } catch { return []; }
}

export default function Shop() {
  const [items, setItems] = useState<Listing[]>([]);
  const [cart, setCart] = useState<CartItem[]>(loadCart);
  const [copyCounts, setCopyCounts] = useState<Record<number, number>>({});
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('Destaques');
  const [languageFilter, setLanguageFilter] = useState('');
  const [cardTypeFilter, setCardTypeFilter] = useState('');
  const [collectionFilter, setCollectionFilter] = useState('');
  const [conditionFilter, setConditionFilter] = useState('');
  const [rarityFilter, setRarityFilter] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [error, setError] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [cartOpen, setCartOpen] = useState(false);
  const [cartAnimating, setCartAnimating] = useState(false);
  const openCart = () => { setCartAnimating(true); window.setTimeout(() => setCartOpen(true), 120); window.setTimeout(() => setCartAnimating(false), 480); }
  const [notice, setNotice] = useState('');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => localStorage.getItem('pokesell-theme') === 'dark' ? 'dark' : 'light');

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('pokesell-theme', theme);
  }, [theme]);
  useEffect(() => {
    localStorage.setItem('pokesell-cart-v1', JSON.stringify(cart));
  }, [cart]);
  useEffect(() => {
    if (!items.length) return;
    setCart(current => {
      let changed = false;
      const synced = current.flatMap(item => {
        const latest = items.find(listing => listing.id === item.listing.id);
        if (!latest || latest.quantity < 1) { changed = true; return []; }
        const quantity = Math.min(item.quantity, latest.quantity);
        if (latest !== item.listing || quantity !== item.quantity) changed = true;
        return [{ listing: latest, quantity }];
      });
      return changed ? synced : current;
    });
  }, [items]);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 2400);
    return () => window.clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    fetch('/api/store/listings').then(async response => {
      if (!response.ok) throw new Error('Não foi possível carregar a loja.');
      setItems(await response.json());
    }).catch(reason => setError(reason.message));
    fetch('/api/store/config').then(response => response.json()).then(config => setWhatsappNumber(config.whatsappNumber || '')).catch(() => {});
  }, []);

  const languageOptions = useMemo(() => [...new Set(items.map(item => item.language).filter(Boolean))].sort(), [items]);
  const collectionOptions = useMemo(() => [...new Set(items.map(item => item.set_name).filter(Boolean))].sort(), [items]);
  const cardTypeOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of items) {
      if (item.category === 'Pokemon') map.set('Pokemon', 'Pokémon');
      else if (item.category === 'Energy') { const subtype = item.energy_type || 'Normal'; map.set(`Energy:${subtype}`, subtype === 'Special' ? 'Energia especial' : 'Energia normal'); }
      else if (item.category === 'Trainer') { const subtype = item.trainer_type || 'Treinador'; map.set(`Trainer:${subtype}`, subtype); }
    }
    return [...map].sort((a,b) => a[1].localeCompare(b[1]));
  }, [items]);
  const conditionOptions = useMemo(() => [...new Set(items.map(item => item.condition).filter(Boolean))].sort(), [items]);
  const rarityOptions = useMemo(() => [...new Set(items.map(item => item.rarity).filter((value): value is string => Boolean(value)))].sort(), [items]);
  const shown = useMemo(() => {
    const term = query.trim().toLowerCase();
    const maxPriceCents = maxPrice ? Number(maxPrice) * 100 : Infinity;
    const found = items.filter(item => (!term || [item.name, item.set_name, item.rarity, item.condition, item.local_id].join(' ').toLowerCase().includes(term)) && (!languageFilter || item.language === languageFilter) && (!collectionFilter || item.set_name === collectionFilter) && (!cardTypeFilter || (cardTypeFilter === 'Pokemon' ? item.category === 'Pokemon' : cardTypeFilter.startsWith('Energy:') ? item.category === 'Energy' && (item.energy_type || 'Normal') === cardTypeFilter.slice(7) : item.category === 'Trainer' && (item.trainer_type || 'Treinador') === cardTypeFilter.slice(8))) && (!conditionFilter || item.condition === conditionFilter) && (!rarityFilter || item.rarity === rarityFilter) && item.price_cents <= maxPriceCents);
    return [...found].sort((a, b) => sort === 'Menor preço' ? a.price_cents - b.price_cents : sort === 'Maior preço' ? b.price_cents - a.price_cents : a.name.localeCompare(b.name));
  }, [items, query, sort, languageFilter, cardTypeFilter, collectionFilter, conditionFilter, rarityFilter, maxPrice]);
  const activeFilterCount = [languageFilter, cardTypeFilter, collectionFilter, conditionFilter, rarityFilter, maxPrice].filter(Boolean).length;
  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const total = cart.reduce((sum, item) => sum + item.quantity * item.listing.price_cents, 0);
  const digits = whatsappNumber.replace(/\D/g, '');
  const whatsappMessage = [
    'Olá! Tenho interesse em comprar estas cartas:',
    ...cart.map(({ listing, quantity }) => `• ${listing.name} — ${listing.set_name} #${listing.local_id} (${listing.language.toUpperCase()}) × ${quantity} — ${money(listing.price_cents * quantity)}`),
    `Total: ${money(total)}`,
  ].join('\n');
  const whatsappUrl = `https://wa.me/${digits}?text=${encodeURIComponent(whatsappMessage)}`;

  function addToCart(listing: Listing, copies: number) {
    const existingQuantity = cart.find(item => item.listing.id === listing.id)?.quantity || 0;
    const added = Math.min(copies, Math.max(0, listing.quantity - existingQuantity));
    if (!added) return;
    setCart(current => {
      const existing = current.find(item => item.listing.id === listing.id);
      if (existing) return current.map(item => item.listing.id === listing.id ? { ...item, quantity: Math.min(item.quantity + added, listing.quantity) } : item);
      return [...current, { listing, quantity: added }];
    });
    setNotice(`${added} ${added === 1 ? 'carta adicionada' : 'cartas adicionadas'} ao carrinho`);
    setCopyCounts(current => ({ ...current, [listing.id]: 1 }));
  }
  function changeQuantity(id: number, delta: number) {
    setCart(current => current.flatMap(item => {
      if (item.listing.id !== id) return [item];
      const quantity = Math.min(item.listing.quantity, item.quantity + delta);
      return quantity > 0 ? [{ ...item, quantity }] : [];
    }));
  }
  function removeFromCart(id: number) {
    setCart(current => current.filter(item => item.listing.id !== id));
    setNotice('Carta removida do carrinho');
  }

  return <main className="shell shop-shell">
    <header className="nav">
      <a href="#" className="logo"><img className="logo-app-icon" src="/pokesell.svg" alt="" aria-hidden="true" data-no-image-viewer/><span>poké<span>sell</span><small>A LOJA DE CARTAS</small></span></a>
      <button className="theme-toggle" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={theme === 'dark' ? 'Ativar tema claro' : 'Ativar tema escuro'}>{theme === 'dark' ? '☀' : '☾'}</button>
      <button className={`shop-bag${cartAnimating ? ' is-animating' : ''}`} aria-label={`Abrir carrinho, ${cartCount} itens`} onClick={openCart}><svg className="shop-cart-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M3 4h2l2.1 10.1a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 1.9-1.4L20 8H6"/><circle cx="9.5" cy="19" r="1.3"/><circle cx="17" cy="19" r="1.3"/></svg><span className="shop-cart-label">Carrinho ({cartCount})</span></button>
    </header>
    <section className="shop-catalog" id="cartas">
      <div className="section-title"><div><h2>Cartas disponíveis <span>({shown.length})</span></h2></div><label className="shop-search"><span>⌕</span><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Busque cartas, coleções ou raridade…" /></label></div>
      <div className={`shop-layout${filtersOpen ? ' filters-open' : ''}`}><aside className="shop-filters" id="shop-filters" aria-label="Filtros da coleção"><div className="shop-filter-heading"><b>Filtros</b><button type="button" onClick={() => { setLanguageFilter(''); setCardTypeFilter(''); setCollectionFilter(''); setConditionFilter(''); setRarityFilter(''); setMaxPrice(''); }}>Limpar</button></div><label>IDIOMA<select value={languageFilter} onChange={event => setLanguageFilter(event.target.value)}><option value="">Todos</option>{languageOptions.map(value => <option key={value} value={value}>{value.toUpperCase()}</option>)}</select></label><label>TIPO DE CARTA<select value={cardTypeFilter} onChange={event => setCardTypeFilter(event.target.value)}><option value="">Todos</option>{cardTypeOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label>COLEÇÃO<select value={collectionFilter} onChange={event => setCollectionFilter(event.target.value)}><option value="">Todas</option>{collectionOptions.map(value => <option key={value}>{value}</option>)}</select></label><label>CONSERVAÇÃO<select value={conditionFilter} onChange={event => setConditionFilter(event.target.value)}><option value="">Todas</option>{conditionOptions.map(value => <option key={value}>{value}</option>)}</select></label><label>RARIDADE<select value={rarityFilter} onChange={event => setRarityFilter(event.target.value)}><option value="">Todas</option>{rarityOptions.map(value => <option key={value}>{value}</option>)}</select></label><label>PREÇO MÁXIMO (R$)<input type="number" min="0" step="0.01" inputMode="decimal" value={maxPrice} onChange={event => setMaxPrice(event.target.value)} placeholder="Sem limite" /></label></aside><div className="shop-results"><div className="shop-controls"><div className="shop-control-start"><span>{shown.length} {shown.length === 1 ? 'carta' : 'cartas'}</span><button className="filter-toggle" type="button" aria-expanded={filtersOpen} aria-controls="shop-filters" onClick={() => setFiltersOpen(open => !open)}><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 7h16M7 12h10m-7 5h4"/><circle cx="8" cy="7" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="11" cy="17" r="2"/></svg>Filtros{activeFilterCount > 0 && <b>{activeFilterCount}</b>}</button></div><label>ORDENAR <select value={sort} onChange={event => setSort(event.target.value)}><option>Destaques</option><option>Menor preço</option><option>Maior preço</option></select></label></div>{error ? <div className="empty"><h3>{error}</h3></div> : shown.length === 0 ? <div className="empty"><div>✳</div><h3>{items.length ? 'Nenhuma carta encontrada.' : 'Estamos preparando as prateleiras.'}</h3><p>{items.length ? 'Tente alterar os filtros ou a busca.' : 'Volte em breve para ver novas cartas.'}</p></div> : <div className="cards shop-cards">{shown.map(item => {
        const inCart = cart.find(cartItem => cartItem.listing.id === item.id)?.quantity || 0;
        const remaining = Math.max(0, item.quantity - inCart);
        const copies = Math.max(1, Math.min(copyCounts[item.id] || 1, Math.max(1, remaining)));
        return <article className="listing shop-listing" key={item.id}>
        <div className="card-image">{item.image_url ? <CardImage src={item.image_url} alt={item.name} /> : <div className="no-image">✦</div>}<span className="status">DISPONÍVEL</span></div>
        <div className="listing-info"><div className="setline">{item.set_name || item.set_id}</div><div className="card-title-line"><h3 style={{fontSize:cardTitleFontSize(item.name,item.local_id,item.set_card_count,15,20,9)}}>{item.name} ({cardNumber(item.local_id,item.set_card_count)})</h3><span className="card-title-badges"><span className="condition-tag" title={item.condition}>{conditionCode(item.condition)}</span><span className="language-flag" role="img" aria-label={languageName(item.language)} title={languageName(item.language)}>{languageFlag(item.language)}</span></span></div>{item.variant&&<small className="card-variant">{item.variant}</small>}<div className="listing-bottom"><b>{money(item.price_cents)}</b><span>{item.quantity} {item.quantity === 1 ? 'disponível' : 'disponíveis'}</span></div><div className="shop-add-controls"><label className="shop-copy-count">Qtd.<span className="qty-stepper"><button type="button" aria-label={`Diminuir quantidade de ${item.name}`} disabled={copies <= 1} onClick={() => setCopyCounts(current => ({ ...current, [item.id]: Math.max(1, copies - 1) }))}>−</button><input aria-label={`Quantidade de ${item.name}`} type="number" min="1" max={Math.max(1, remaining)} value={copies} onChange={event => setCopyCounts(current => ({ ...current, [item.id]: Math.max(1, Math.min(Number(event.target.value) || 1, Math.max(1, remaining))) }))} /><button type="button" aria-label={`Aumentar quantidade de ${item.name}`} disabled={copies >= remaining} onClick={() => setCopyCounts(current => ({ ...current, [item.id]: Math.min(remaining, copies + 1) }))}>＋</button></span></label><button className="interest" type="button" aria-label={remaining === 0 ? `Limite atingido para ${item.name}` : `Adicionar ${item.name} ao carrinho`} title={remaining === 0 ? 'Limite no carrinho' : 'Adicionar ao carrinho'} disabled={remaining === 0} onClick={() => addToCart(item, copies)}><span aria-hidden="true">＋</span></button>{inCart > 0 && <button className="remove-card-from-cart" type="button" aria-label={`Remover ${item.name} do carrinho`} title="Remover do carrinho" onClick={() => removeFromCart(item.id)}><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 3v6m4-6v6" /></svg></button>}</div></div>
      </article>})}</div>}</div></div>
    </section>
    <footer><a href="#" className="logo"><img className="logo-app-icon" src="/pokesell.svg" alt="" aria-hidden="true" data-no-image-viewer/><span>poké<span>sell</span><small>A LOJA DE CARTAS</small></span></a><small>Dados e imagens das cartas via TCGdex</small></footer>
    {notice && <div className="cart-toast" role="status">✓ &nbsp; {notice}</div>}
    {cartOpen && <div className="cart-backdrop" onClick={() => setCartOpen(false)}><aside className="cart-drawer" onClick={event => event.stopPropagation()} aria-label="Carrinho de compras">
      <div className="cart-heading"><div><div className="eyebrow">SUA SELEÇÃO</div><h2>Carrinho ({cartCount})</h2></div><button className="cart-close" onClick={() => setCartOpen(false)} aria-label="Fechar carrinho">×</button></div>
      {cart.length === 0 ? <div className="cart-empty"><span>✳</span><h3>Seu carrinho está vazio.</h3><p>Adicione uma carta para começar.</p><button className="submit" onClick={() => setCartOpen(false)}>Ver cartas <span>↗</span></button></div> : <>
        <div className="cart-items">{cart.map(({ listing, quantity }) => <article className="cart-item" key={listing.id}><CardImage src={listing.image_url} alt={listing.name} /><div className="cart-item-main"><b className="card-title-line"><span className="card-title-name" style={{fontSize:cardTitleFontSize(listing.name,listing.local_id,listing.set_card_count,13,28,9)}}>{listing.name} ({cardNumber(listing.local_id,listing.set_card_count)})</span><span className="card-title-badges"><span className="condition-tag" title={listing.condition}>{conditionCode(listing.condition)}</span><span className="language-flag" role="img" aria-label={languageName(listing.language)} title={languageName(listing.language)}>{languageFlag(listing.language)}</span></span></b><small>{listing.set_name}{listing.variant?' · '+listing.variant:''}</small><strong>{money(listing.price_cents * quantity)}</strong><div className="cart-quantity"><button onClick={() => changeQuantity(listing.id, -1)} aria-label="Diminuir quantidade">−</button><span>{quantity}</span><button onClick={() => changeQuantity(listing.id, 1)} disabled={quantity >= listing.quantity} aria-label="Aumentar quantidade">＋</button><button className="cart-remove" onClick={() => setCart(current => current.filter(item => item.listing.id !== listing.id))}>Remover</button></div></div></article>)}</div>
        <div className="cart-summary"><div><span>Total</span><b>{money(total)}</b></div>{digits ? <a className="whatsapp-checkout" href={whatsappUrl} target="_blank" rel="noreferrer">Continuar pelo WhatsApp <span>↗</span></a> : <p className="cart-contact-note">A loja ainda não configurou o número do WhatsApp.</p>}<small>A mensagem incluirá as cartas e quantidades do seu carrinho.</small></div>
      </>}
    </aside></div>}
    <ImageViewer/>
  </main>;
}
