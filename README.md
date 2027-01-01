# PokéSell

Dois aplicativos no mesmo repositório, implantados como serviços Railway separados:

- **Administração do estoque** (`index.html`): login, busca no TCGdex, gerenciamento de estoque e criação, entrega e exclusão de pedidos com nome e telefone da pessoa compradora.
- **Loja pública** (`shop.html`): catálogo para clientes com busca, ordenação, sacola e pedido enviado pelo WhatsApp.

Os dois serviços usam o **mesmo banco PostgreSQL dedicado ao PokéSell**, separado do banco do TERMO. O TCGdex fornece os dados e as imagens das cartas; o PokéSell guarda os anúncios e os detalhes informados pela loja.

## Desenvolvimento local

```sh
npm install
DATABASE_URL=postgresql://... ADMIN_PASSWORD=senha-local SESSION_SECRET=use-um-segredo-longo npm run dev
```

Abra `http://localhost:5173/` para administrar o estoque e `http://localhost:5173/shop.html` para ver a loja. Sem `DATABASE_URL`, o modo local salva anúncios e pedidos em `data/pokesell-local.json`, que permanece entre reinicializações e não é enviado ao Git. `ADMIN_PASSWORD` protege a administração. `STORE_WHATSAPP_NUMBER` define o número da loja, incluindo código do país e DDD, usado para enviar o pedido pelo WhatsApp (por exemplo, `5511999999999`).

## Implantar os dois apps no Railway

Crie um serviço PostgreSQL exclusivo para o PokéSell. Implante este repositório duas vezes como serviços Railway. Os dois devem usar `npm run build` para compilar e `npm start` para iniciar. Configure o mesmo `DATABASE_URL` do banco PokéSell em ambos.

| Serviço Railway | `APP_VARIANT` | Outras variáveis | App servido na raiz |
| --- | --- | --- | --- |
| `pokesell-admin` | `admin` | `ADMIN_PASSWORD`, `SESSION_SECRET` | Administração do estoque |
| `pokesell-storefront` | `storefront` | `STORE_WHATSAPP_NUMBER` | Loja pública |

Configure `DATABASE_SSL=true` nos dois serviços somente se a conexão do banco exigir SSL. Use uma referência Railway para o PostgreSQL dedicado ao PokéSell. Não conecte nenhum dos serviços ao banco do TERMO.

A compilação gera `dist/index.html` e `dist/shop.html`; `APP_VARIANT` escolhe qual página será servida na raiz. A administração exige sessão autenticada para ler e alterar o estoque. `/api/health` informa a variante para a verificação de saúde do Railway.

As cartas são pesquisadas no idioma escolhido no formulário de cadastro. Idioma, categoria (Pokémon, Energia normal/especial ou Treinador e seu subtipo), coleção, preço, estado da carta (NM, SP, MP, HP ou D), quantidade e disponibilidade do anúncio são guardados no PostgreSQL. O PWA permite instalar os dois apps e mantém o tema claro/escuro escolhido no dispositivo.

```sh
npm run typecheck
npm run build
```

Para instalar no Android, abra o app no Samsung Internet e escolha **Adicionar página a → Tela inicial**. No iPhone/iPad, abra no Safari, toque em **Compartilhar → Adicionar à Tela de Início**. Cada serviço publica seu próprio nome e ícone PWA: `PokéSell Admin` para o admin e `PokéSell` para a loja.
