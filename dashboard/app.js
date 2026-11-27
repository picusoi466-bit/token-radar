// Token Radar dashboard. Reads window.RADAR (written beside dashboard/ by
// main.ts) and renders the ranked board, filters, sort and a per-protocol
// detail drawer. No network: every byte shown is in data.js.
//
// The page recomputes each row from the snapshot figures with impliedOf(),
// and rebuilds each farm plan with farmSteps() — the same derivation main.ts
// writes to board.json, so the page and the board are visibly one model.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', preOnly: true, sort: 'implied', dir: -1, selected: null };

  var usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd0.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }

  // The model, one function: implied = round(tvl x 0.35 x growth x age).
  // Growth is change_7d clamped to [-50, 150], weighted 0.6; age is days
  // since first listing, capped at 1460, worth up to +50%; unknown age 365d.
  function impliedOf(row, model) {
    var growth = Math.min(model.growth_cap, Math.max(model.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * model.growth_weight;
    var age = row.age_days === null || row.age_days === undefined ? model.unknown_age_days : row.age_days;
    var ageMult = 1 + (Math.min(Math.max(age, 0), model.age_days_cap) / model.age_days_cap) * model.age_premium;
    return Math.min(1e14, Math.max(1, Math.round(row.tvl_usd * model.base_multiple * growthMult * ageMult)));
  }

  // The farm plan, same derivation as lib/model.ts: category, chains, TVL
  // and age decide the action, the capital, the hold and every cost/time.
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) {
    if (p.tvl_usd >= 1e9) return 300;
    if (p.tvl_usd >= 1e8) return 150;
    if (p.tvl_usd >= 25e6) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 60;
    if (age < 180) return 90;
    if (age < 365) return 60;
    return 45;
  }
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Lend $' + capital + ' of USDC on ' + name + ' (' + chain + ') and leave it supplied so it earns yield and counts as usage.';
    if (c.indexOf('dex') >= 0 || c.indexOf('leveraged farm') >= 0 || c.indexOf('liquidity manager') >= 0 || c.indexOf('farm') >= 0) return 'Add $' + capital + ' of liquidity to ' + name + "'s deepest pool on " + chain + ' and keep the LP position open.';
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' of USDC into ' + chain + ' through ' + name + ', then use the bridged funds in a second app on that chain.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'Stake $' + capital + " of the chain's staking asset through " + name + ' on ' + chain + ' and keep the receipt token.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('basis trad') >= 0) return 'Deposit $' + capital + ' of USDC as collateral on ' + name + ' (' + chain + ') and open one small hedged trade.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' on ' + name + ' (' + chain + ') and take one position in an active market.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('yield aggregator') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and hold the vault shares.';
    if (c.indexOf('stable') >= 0 || c.indexOf('rwa') >= 0) return 'Mint $' + capital + ' of the yield-bearing asset on ' + name + ' (' + chain + ') and hold it in your wallet.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy active.';
    if (c.indexOf('yield') >= 0) return 'Deposit $' + capital + " into " + name + "'s highest-yield vault on " + chain + ' and leave it compounding.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  // The weekly upkeep, same derivation as lib/model.ts: the action that
  // keeps the farm alive depends on the protocol's category. Mirrored word
  // for word in lib/model.ts: change one and change the other, or the drawer
  // and board.json disagree.
  function weeklyFor(p) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply or borrow once a week on ' + name + ' so the position shows fresh activity.';
    if (c.indexOf('dex') >= 0 || c.indexOf('leveraged farm') >= 0 || c.indexOf('liquidity manager') >= 0 || c.indexOf('farm') >= 0) return 'Swap once a week through ' + name + ' or adjust the LP position when its range drifts.';
    if (c.indexOf('bridge') >= 0) return 'Bridge a small amount once a week through ' + name + ' to a second app on the destination chain.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'Restake the staking rewards once a week through ' + name + ' and top up the stake when you can.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('basis trad') >= 0) return 'Open and close one small hedged trade a week on ' + name + ' to keep the account active.';
    if (c.indexOf('prediction') >= 0) return 'Take a position in one new market each week on ' + name + ' and settle the old ones.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('yield aggregator') >= 0) return "Check the vault's allocation once a week on " + name + ' and add to it when the yield holds.';
    if (c.indexOf('stable') >= 0 || c.indexOf('rwa') >= 0) return 'Mint or redeem a small amount once a week on ' + name + ' so the wallet stays active.';
    if (c.indexOf('insurance') >= 0) return "Check the cover's expiry once a week on " + name + ' and renew or top it up before it lapses.';
    if (c.indexOf('yield') >= 0) return 'Harvest or compound the yield once a week on ' + name + ' instead of letting it sit.';
    return 'Do one qualifying action each week on ' + name + ', such as a deposit, a swap, a borrow or a vote.';
  }
  function farmSummary(p) {
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    return 'Farm with $' + capital + ' · hold ' + hold + ' days · about $2 of gas a week';
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + " Hold the position and check the protocol's own page.";
    return s;
  }
  function farmSteps(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    var bridge = chain === 'Ethereum'
      ? 'Fund the wallet with $' + capital + ' of USDC plus $20 of ETH for gas on Ethereum mainnet.'
      : "Bridge $" + capital + ' of USDC to ' + chain + " with the chain's official bridge, then keep $5 of the chain's gas token in the wallet.";
    return [
      { text: 'Open a fresh wallet used only for this farm, write its seed phrase on paper and store it offline.', cost: 'free to create', time: '5 minutes' },
      { text: bridge, cost: chain === 'Ethereum' ? 'about $20 of gas' : 'about $3 of bridge fees and gas', time: chain === 'Ethereum' ? '5 minutes' : '10 to 20 minutes for the bridge' },
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and about $' + (capital >= 150 ? 8 : 4) + ' of gas', time: '15 minutes to set up' },
      { text: weeklyFor(p), cost: 'about $2 of gas a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days and check the protocol\'s own points or rewards page once a week.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: 'When you exit, claim only from the link the protocol itself publishes, then unwind the position in one transaction.', cost: 'about $4 of gas to unwind, and never pay to claim', time: '10 minutes' }
    ].map(stepText);
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('pre') === '0') state.preOnly = false;
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.selected) params.set('p', state.selected);
    if (!state.preOnly) params.set('pre', '0');
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function visibleRows() {
    var q = state.q.trim().toLowerCase();
    var list = DATA.rows.filter(function (r) {
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
    if (!state.preOnly) {
      var live = DATA.live.filter(function (r) {
        if (state.category !== 'all' && r.category !== state.category) return false;
        if (!q) return true;
        var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
        return hay.indexOf(q) >= 0;
      }).map(function (r) {
        return { rank: null, slug: r.slug, name: r.name, category: r.category, chains: r.chains, tvl_usd: r.tvl_usd, change_7d: r.change_7d, mcap_usd: r.mcap_usd, listed_at: null, age_days: null, implied_value_usd: r.mcap_usd || 0, live: true };
      });
      list = list.concat(live);
    }
    return list;
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' },
        el('span', { class: 'ring', 'aria-hidden': 'true' }),
        el('div', null, el('b', { text: 'TOKEN RADAR' }), el('span', { text: 'Pre-token protocols, ranked by implied value' }))
      ),
      el('div', { class: 'top-meta' },
        el('span', { class: 'chip', html: 'Snapshot <b>' + DATA.as_of + '</b>' }),
        el('span', { class: 'chip', html: 'Model <b>' + DATA.model_version + '</b>' }),
        el('span', { class: 'chip', html: 'Source <b>DefiLlama</b>' })
      )
    );
  }

  function hero() {
    var top = DATA.rows[0];
    return el('section', { class: 'hero' },
      el('div', null,
        el('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        el('p', { html: 'The watchlist is the floor: every protocol with at least <b>$' + Math.round(DATA.floor_usd / 1e6) + 'M</b> of TVL and no token on record. The early radar adds <b>' + DATA.early_size + '</b> pre-token protocols below that floor — every rankable one, not just the largest. Implied value is a model of what a token would be worth if the protocol\'s record stayed as it is — not a promise, and not a prediction of a launch.' })
      ),
      el('div', { class: 'stats' },
        el('div', { class: 'stat' }, el('span', { text: 'Watchlist covered' }), el('b', { html: DATA.watchlist_size + ' <em>/ ' + DATA.watchlist_size + '</em>' })),
        el('div', { class: 'stat' }, el('span', { text: 'Pre-token rows' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'stat' }, el('span', { text: 'Early rows below floor' }), el('b', { text: String(DATA.early_size) })),
        el('div', { class: 'stat' }, el('span', { text: 'Top implied value' }), el('b', { text: top ? fmtUsd(top.implied_value_usd) : 'n/a' }))
      )
    );
  }

  function controls() {
    var cats = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var select = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      cats.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    select.addEventListener('change', function () { state.category = select.value; writeHash(); render(); });
    var toggle = el('button', { type: 'button', class: 'toggle-btn', 'aria-pressed': state.preOnly ? 'true' : 'false', 'aria-label': 'Pre-token only', onclick: function () { state.preOnly = !state.preOnly; writeHash(); render(); } },
      el('span', { class: 'dot', 'aria-hidden': 'true' }),
      'Pre-token only'
    );
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
      el('div', { class: 'field' }, el('label', { text: 'Token status' }), toggle),
      el('span', { class: 'count', text: visibleRows().length + ' rows shown' })
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  function boardTable() {
    var list = sortedRows(visibleRows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search, pick another category, or turn the pre-token toggle back on.' }),
        el('button', { class: 'btn primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.preOnly = true; writeHash(); render(); } })
      ));
    }
    var max = 1;
    list.forEach(function (r) { if (r.implied_value_usd > max) max = r.implied_value_usd; });
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var tr = el('tr', {
        'class': state.selected === r.slug ? 'sel' : null,
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: r.live ? 'live' : String(r.rank) }),
        el('td', null, el('div', { class: 'namecell' },
          el('div', { class: 'namerow' },
            el('b', { text: r.name }),
            r.watchlist ? el('span', { class: 'wl', text: 'WL' }) : null
          ),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: r.live ? '—' : fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'ival' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', null, r.live ? el('span', { class: 'pill live', text: 'already trades' }) : el('span', { class: 'pill', text: 'no token' }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('implied', 'Implied value'),
            el('th', { scope: 'col', text: 'Token' })
          )),
          tbody
        )
      )
    );
  }

  function modelPanel() {
    var m = DATA.model;
    return el('section', { class: 'panel model' },
      el('h2', null, 'How implied value is computed ', el('span', { text: 'model ' + DATA.model_version })),
      el('p', { class: 'sub', text: 'One function of the snapshot figures scores every row. No protocol name is special-cased, and no row is hand-picked.' }),
      el('div', { class: 'formula', html:
        'implied = round( tvl_usd x <b>' + m.base_multiple + '</b> x (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x <b>' + m.growth_weight + '</b>) x (1 + min(age_days, ' + m.age_days_cap + ') / ' + m.age_days_cap + ' x <b>' + m.age_premium + '</b>) )'
      }),
      el('p', { class: 'sub', text: 'TVL and seven-day growth come from the snapshot. Age is the time since the protocol was first listed — the best record of how long it has run with no token; an unlisted age uses ' + m.unknown_age_days + ' days. The 0.35 base multiple is a stated assumption: the traded protocols in the snapshot show no single market-cap-to-TVL multiple, so the model states one and applies it to every row alike. Protocols whose token already trades are set apart in the Live rows below the toggle: their market cap is a fact, not a model.' })
    );
  }

  var drawer = el('aside', { class: 'drawer', id: 'detail', hidden: 'hidden', 'aria-label': 'Protocol detail' });
  function closeDetail() {
    drawer.setAttribute('hidden', 'hidden');
    drawer.textContent = '';
    state.selected = null;
    writeHash();
    render();
  }

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    drawer.textContent = '';
    var steps = farmSteps(row);
    var recomputed = impliedOf(row, DATA.model);
    drawer.appendChild(el('div', { class: 'd-head' },
      el('div', null,
        el('span', { class: 'rank', text: 'RANK ' + row.rank + ' OF ' + DATA.board_size + '  ·  NO TOKEN ON RECORD' + (row.watchlist ? '  ·  WATCHLIST' : '') }),
        el('h2', { text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') + ' · listed ' + (row.listed_at || 'date unknown') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: closeDetail })
    ));
    drawer.appendChild(el('section', { class: 'd-sec' },
      el('h3', { text: 'Implied value breakdown' }),
      el('div', { class: 'grid' },
        el('div', { class: 'cell' }, el('span', { text: 'TVL' }), el('b', { text: fmtUsd(row.tvl_usd) })),
        el('div', { class: 'cell' }, el('span', { text: 'Seven-day growth' }), el('b', { text: fmtPct(row.change_7d) })),
        el('div', { class: 'cell' }, el('span', { text: 'Age with no token' }), el('b', { text: fmtAge(row.age_days) })),
        el('div', { class: 'cell' }, el('span', { text: 'Growth multiplier' }), el('b', { text: String(row.growth_multiplier) })),
        el('div', { class: 'cell' }, el('span', { text: 'Age multiplier' }), el('b', { text: String(row.age_multiplier) })),
        el('div', { class: 'cell' }, el('span', { text: 'Base (TVL x 0.35)' }), el('b', { text: fmtUsd(Math.round(row.tvl_usd * DATA.model.base_multiple)) })),
        el('div', { class: 'cell wide' }, el('span', { text: 'Implied value' }), el('b', { text: fmtUsd(row.implied_value_usd) }))
      ),
      el('p', { class: 'note', text: 'The page recomputes this row as ' + fmtUsd(recomputed) + (recomputed === row.implied_value_usd ? ' — the same number board.json carries.' : ' — which differs from the board: the data would be stale.') + ' An estimate, not a price.' })
    ));
    drawer.appendChild(el('section', { class: 'd-sec' },
      el('h3', { text: 'Farm plan — six steps' }),
      el('p', { class: 'farmsum', text: farmSummary(row) }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    drawer.removeAttribute('hidden');
    drawer.scrollTop = 0;
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(hero());
    shell.appendChild(controls());
    shell.appendChild(boardTable());
    shell.appendChild(modelPanel());
    shell.appendChild(el('p', { class: 'foot', text: 'Token Radar · snapshot ' + DATA.as_of + ' · DefiLlama protocol index · implied values are a model, not a promise' }));
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!drawer.isConnected) app.appendChild(drawer);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !drawer.hasAttribute('hidden')) closeDetail();
  });
})();
