import { useEffect, useMemo, useState } from 'react';

type Listing = { id: number; card_id: string; name: string; set_name: string; set_id: string; local_id: string; image_url: string | null; rarity: string | null; language: string; price_cents: number; quantity: number; condition: string; status: string };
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
  const [error, setError] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [cartOpen, setCartOpen] = useState(false);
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

  const shown = useMemo(() => {
    const term = query.trim().toLowerCase();
    const found = items.filter(item => !term || [item.name, item.set_name, item.rarity, item.condition, item.local_id].join(' ').toLowerCase().includes(term));
    return [...found].sort((a, b) => sort === 'Menor preço' ? a.price_cents - b.price_cents : sort === 'Maior preço' ? b.price_cents - a.price_cents : a.name.localeCompare(b.name));
  }, [items, query, sort]);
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
    setNotice(`${added} ${added === 1 ? 'carta adicionada' : 'cartas adicionadas'} à sacola`);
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
    setNotice('Carta removida da sacola');
  }

  return <main className="shell shop-shell">
    <header className="nav">
      <a href="#" className="logo"><span className="logo-ball">P</span><span>poké<span>sell</span><small>A LOJA DE CARTAS</small></span></a>
      <nav><a className="nav-active" href="#cartas">Ver cartas</a><a href="#about">Sobre</a></nav>
      <button className="theme-toggle" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={theme === 'dark' ? 'Ativar tema claro' : 'Ativar tema escuro'}>{theme === 'dark' ? '☀' : '☾'}</button>
      <button className="shop-bag" onClick={() => setCartOpen(true)}>Sacola ({cartCount}) <span>↗</span></button>
    </header>
    <section className="shop-hero">
      <div className="eyebrow"><span /> UMA CARTA ESPECIAL PARA O SEU FICHÁRIO</div>
      <h1>Encontre aquela<br />que você <em>procurava.</em></h1>
      <p>Cartas com história, prontas para fazer parte de uma nova coleção.</p>
      <a className="cta" href="#cartas">Ver a coleção <b>↓</b></a>
      <div className="shop-stamp">TCG<br /><b>✳</b><br />ACHADOS</div>
    </section>
    <section className="shop-catalog" id="cartas">
      <div className="section-title"><div><div className="eyebrow">ESCOLHIDAS COM CARINHO</div><h2>Cartas disponíveis <span>({shown.length})</span></h2></div><label className="shop-search"><span>⌕</span><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Busque cartas, coleções ou raridade…" /></label></div>
      <div className="shop-controls"><span>{shown.length} cartas prontas para um novo lar</span><label>ORDENAR <select value={sort} onChange={event => setSort(event.target.value)}><option>Destaques</option><option>Menor preço</option><option>Maior preço</option></select></label></div>
      {error ? <div className="empty"><h3>{error}</h3></div> : shown.length === 0 ? <div className="empty"><div>✳</div><h3>{items.length ? 'Nenhuma carta encontrada.' : 'Estamos preparando as prateleiras.'}</h3><p>{items.length ? 'Tente outro nome, coleção ou raridade.' : 'Volte em breve para ver novas cartas.'}</p></div> : <div className="cards shop-cards">{shown.map(item => {
        const inCart = cart.find(cartItem => cartItem.listing.id === item.id)?.quantity || 0;
        const remaining = Math.max(0, item.quantity - inCart);
        const copies = Math.max(1, Math.min(copyCounts[item.id] || 1, Math.max(1, remaining)));
        return <article className="listing shop-listing" key={item.id}>
        <div className="card-image">{item.image_url ? <img src={item.image_url} alt={item.name} /> : <div className="no-image">✦</div>}<span className="status">DISPONÍVEL</span></div>
        <div className="listing-info"><div className="setline">{item.set_name || item.set_id}<span>#{item.local_id}</span></div><h3>{item.name}</h3><div className="card-meta">{item.rarity || 'Pokémon TCG'} <span>·</span> {item.condition} <span>·</span> {item.language.toUpperCase()}</div><div className="listing-bottom"><b>{money(item.price_cents)}</b><span>{item.quantity} disponíveis</span></div><div className="shop-add-controls"><label className="shop-copy-count">Qtd.<span className="qty-stepper"><button type="button" aria-label={`Diminuir quantidade de ${item.name}`} disabled={copies <= 1} onClick={() => setCopyCounts(current => ({ ...current, [item.id]: Math.max(1, copies - 1) }))}>−</button><input aria-label={`Quantidade de ${item.name}`} type="number" min="1" max={Math.max(1, remaining)} value={copies} onChange={event => setCopyCounts(current => ({ ...current, [item.id]: Math.max(1, Math.min(Number(event.target.value) || 1, Math.max(1, remaining))) }))} /><button type="button" aria-label={`Aumentar quantidade de ${item.name}`} disabled={copies >= remaining} onClick={() => setCopyCounts(current => ({ ...current, [item.id]: Math.min(remaining, copies + 1) }))}>＋</button></span></label><button className="interest" disabled={remaining === 0} onClick={() => addToCart(item, copies)}>{remaining === 0 ? 'Limite na sacola' : 'Adicionar à sacola'} <span>＋</span></button>{inCart > 0 && <button className="remove-card-from-cart" onClick={() => removeFromCart(item.id)}>Remover da sacola <span>×</span></button>}</div></div>
      </article>})}</div>}
    </section>
    <section className="shop-note" id="about"><div className="shop-note-mark">✳</div><div><div className="eyebrow">CARTAS ESPECIAIS MERECEM UM BOM LAR</div><h2>Feitas para jogar.<br /><em>Guardadas com carinho.</em></h2></div><p>Cada anúncio informa coleção, raridade, conservação e quantidade para você encontrar a carta certa.</p></section>
    <footer><a href="#" className="logo"><span className="logo-ball">P</span><span>poké<span>sell</span><small>A LOJA DE CARTAS</small></span></a><span>Encontre alegria em cada pacote. <b>✳</b></span><small>Dados e imagens das cartas via TCGdex</small></footer>
    {notice && <div className="cart-toast" role="status">✓ &nbsp; {notice}</div>}
    {cartOpen && <div className="cart-backdrop" onClick={() => setCartOpen(false)}><aside className="cart-drawer" onClick={event => event.stopPropagation()} aria-label="Sacola de compras">
      <div className="cart-heading"><div><div className="eyebrow">SUA SELEÇÃO</div><h2>Sacola ({cartCount})</h2></div><button className="cart-close" onClick={() => setCartOpen(false)} aria-label="Fechar sacola">×</button></div>
      {cart.length === 0 ? <div className="cart-empty"><span>✳</span><h3>Sua sacola está vazia.</h3><p>Adicione uma carta para começar.</p><button className="submit" onClick={() => setCartOpen(false)}>Ver cartas <span>↗</span></button></div> : <>
        <div className="cart-items">{cart.map(({ listing, quantity }) => <article className="cart-item" key={listing.id}><img src={listing.image_url || ''} alt={listing.name} /><div className="cart-item-main"><b>{listing.name}</b><small>{listing.set_name} · #{listing.local_id} · {listing.language.toUpperCase()}</small><strong>{money(listing.price_cents * quantity)}</strong><div className="cart-quantity"><button onClick={() => changeQuantity(listing.id, -1)} aria-label="Diminuir quantidade">−</button><span>{quantity}</span><button onClick={() => changeQuantity(listing.id, 1)} disabled={quantity >= listing.quantity} aria-label="Aumentar quantidade">＋</button><button className="cart-remove" onClick={() => setCart(current => current.filter(item => item.listing.id !== listing.id))}>Remover</button></div></div></article>)}</div>
        <div className="cart-summary"><div><span>Total</span><b>{money(total)}</b></div>{digits ? <a className="whatsapp-checkout" href={whatsappUrl} target="_blank" rel="noreferrer">Continuar pelo WhatsApp <span>↗</span></a> : <p className="cart-contact-note">A loja ainda não configurou o número do WhatsApp.</p>}<small>A mensagem incluirá as cartas e quantidades da sua sacola.</small></div>
      </>}
    </aside></div>}
  </main>;
}
