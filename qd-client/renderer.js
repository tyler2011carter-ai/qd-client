const $ = s => document.querySelector(s);
const h = (t, p = {}, ...k) => { const e = Object.assign(document.createElement(t), p); e.append(...k); return e; };
const say = (m, bad) => { const s = $('#status'); s.textContent = m; s.className = bad ? 'err' : ''; };
let S;
document.querySelectorAll('nav button').forEach(b => b.onclick = () => {
  document.querySelectorAll('nav button,section').forEach(x => x.classList.remove('on'));
  b.classList.add('on'); $('#' + b.dataset.t).classList.add('on'); });

// ---------- Mods (Modrinth) ----------
async function refreshInstalled() {
  const box = $('#installed'); box.replaceChildren();
  for (const f of await api.list(S.dir)) box.append(h('div', { className: 'mod' },
    h('div', { className: 't', textContent: f }),
    h('button', { className: 'btn', textContent: '✕', onclick: async () => { await api.remove(S.dir, f); refreshInstalled(); } })));
}
const clean = m => m.replace(/^Error invoking.*?Error: /, '');
async function search() {
  S = await api.set({ mc: $('#mc').value.trim(), loader: $('#loader').value, src: $('#src').value, cfKey: $('#cfKey').value.trim() });
  const q = $('#q').value.trim(); say('Searching…');
  try {
    let items, total;
    if (S.src === 'curseforge') {
      const r = await api.cfSearch(q, S); total = r.pagination.totalCount;
      items = r.data.map(m => ({ title: m.name, desc: m.summary, icon: m.logo && m.logo.thumbnailUrl, dl: m.downloadCount, install: () => api.cfInstall({ modId: m.id, mc: S.mc, loader: S.loader, dir: S.dir }) }));
    } else {
      const facets = [['project_type:mod'], ['categories:' + S.loader], ['versions:' + S.mc]];
      const r = await api.json(`https://api.modrinth.com/v2/search?limit=25&index=${q ? 'relevance' : 'downloads'}&query=${encodeURIComponent(q)}&facets=${encodeURIComponent(JSON.stringify(facets))}`);
      total = r.total_hits;
      items = r.hits.map(p => ({ title: p.title, desc: p.description, icon: p.icon_url, dl: p.downloads, install: () => api.install({ projectId: p.project_id, mc: S.mc, loader: S.loader, dir: S.dir }) }));
    }
    const box = $('#results'); box.replaceChildren();
    for (const it of items) {
      const btn = h('button', { className: 'btn pri', textContent: 'Install' });
      btn.onclick = async () => {
        btn.disabled = true; btn.textContent = '…';
        try { const got = await it.install(); say('Installed: ' + got.join(', ')); btn.textContent = '✓'; refreshInstalled(); }
        catch (e) { say(clean(e.message), true); btn.disabled = false; btn.textContent = 'Install'; }
      };
      box.append(h('div', { className: 'mod' }, h('img', { src: it.icon || '' }),
        h('div', { className: 't' }, h('b', { textContent: it.title }), h('div', { className: 'd', textContent: it.desc }),
          h('div', { className: 'd', textContent: (it.dl || 0).toLocaleString() + ' downloads' })), btn));
    }
    say(`${total.toLocaleString()} mods for ${S.loader} ${S.mc}`);
  } catch (e) { say(clean(e.message), true); }
}
const keyVis = () => { $('#cfKey').style.display = $('#src').value === 'curseforge' ? '' : 'none'; };

// ---------- Chess ----------
let game = new Chess(), start = null, line = [], idx = 0, flipped = false, sel = null;
const G = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟' };
function rebuild(n) { game = start ? new Chess(start) : new Chess(); for (let i = 0; i < n; i++) game.move(line[i]); idx = n; draw(); }
function draw() {
  const b = $('#board'); b.replaceChildren();
  const hints = sel ? game.moves({ square: sel, verbose: true }).map(m => m.to) : [];
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    const file = flipped ? 7 - c : c, rank = flipped ? r : 7 - r, name = 'abcdefgh'[file] + (rank + 1);
    const p = game.get(name);
    const el = h('div', { className: 'sq ' + ((file + rank) % 2 ? 'l' : 'd') + (sel === name ? ' sel' : '') + (hints.includes(name) ? ' hint' : ''),
      onclick: () => click(name) });
    if (p) el.append(h('span', { className: p.color === 'w' ? 'w' : 'k', textContent: G[p.type.toUpperCase()] }));
    b.append(el);
  }
  $('#info').textContent = game.in_checkmate() ? 'Checkmate' : game.in_draw() ? 'Draw' : (game.turn() === 'w' ? 'White' : 'Black') + ' to move' + (game.in_check() ? ' (check)' : '');
}
function click(sq) {
  if (sel && game.moves({ square: sel, verbose: true }).some(m => m.to === sq)) {
    const m = game.move({ from: sel, to: sq, promotion: 'q' });
    line = line.slice(0, idx).concat(m.san); idx = line.length; sel = null;
  } else { const p = game.get(sq); sel = p && p.color === game.turn() ? sq : null; }
  draw();
}
$('#prev').onclick = () => idx > 0 && rebuild(idx - 1);
$('#next').onclick = () => idx < line.length && rebuild(idx + 1);
$('#flip').onclick = () => { flipped = !flipped; draw(); };
$('#newg').onclick = () => { start = null; line = []; sel = null; rebuild(0); $('#panel').replaceChildren(); };

const cc = p => api.json('https://api.chess.com/pub/' + p);
const user = () => { const u = $('#user').value.trim().toLowerCase(); api.set({ chess: u }); return u; };
$('#prof').onclick = async () => { try {
  const u = user(), [p, s] = await Promise.all([cc(`player/${u}`), cc(`player/${u}/stats`)]);
  const rt = k => s[k] ? `${k.replace('chess_', '')}: ${s[k].last.rating}` : null;
  $('#panel').replaceChildren(h('h3', { textContent: p.username + (p.title ? ' (' + p.title + ')' : '') }),
    h('div', { textContent: ['chess_rapid', 'chess_blitz', 'chess_bullet', 'chess_daily'].map(rt).filter(Boolean).join(' · ') }));
} catch (e) { say('chess.com: ' + e.message, true); } };
$('#games').onclick = async () => { try {
  const u = user(), { archives } = await cc(`player/${u}/games/archives`);
  if (!archives.length) return say('No games found');
  const { games } = await api.json(archives[archives.length - 1]);
  const box = $('#glist'); box.replaceChildren();
  for (const g of games.reverse().slice(0, 20)) box.append(h('div', {
    textContent: `${g.white.username} vs ${g.black.username} · ${g.time_class} · ${g.white.result === 'win' ? '1-0' : g.black.result === 'win' ? '0-1' : '½-½'}`,
    onclick: () => { const t = new Chess(); if (!t.load_pgn(g.pgn)) return say('Could not parse PGN', true);
      line = t.history(); start = null; flipped = g.black.username.toLowerCase() === u; sel = null; rebuild(0); say('Loaded — use ◀ ▶ to step through'); } }));
} catch (e) { say('chess.com: ' + e.message, true); } };
$('#puz').onclick = async () => { try { const p = await cc('puzzle');
  start = p.fen; line = []; sel = null; flipped = p.fen.split(' ')[1] === 'b'; rebuild(0);
  $('#panel').replaceChildren(h('h3', { textContent: p.title }), h('a', { href: p.url, textContent: 'Open on chess.com', target: '_blank' }));
} catch (e) { say('chess.com: ' + e.message, true); } };

// ---------- Instances ----------
function renderInst() {
  const s = $('#inst'), list = S.instances || [];
  s.replaceChildren(h('option', { value: '', textContent: '(current folder)' }), ...list.map((i, n) => h('option', { value: n, textContent: i.name + (i.launcher ? ' · ' + i.launcher : '') })));
  const n = list.findIndex(i => i.dir === S.dir); s.value = n < 0 ? '' : n;
}
async function useInst(i) {
  const p = { dir: i.dir }; if (i.mc) p.mc = i.mc; if (i.loader) p.loader = i.loader;
  S = await api.set(p); $('#mc').value = S.mc; $('#loader').value = S.loader; $('#dir').value = S.dir; renderInst(); refreshInstalled();
}
async function addInst(i) { const list = (S.instances || []).filter(x => x.dir !== i.dir).concat(i); S = await api.set({ instances: list }); await useInst(i); }
function initInstances() {
  $('#inst').onchange = () => { const i = (S.instances || [])[$('#inst').value]; if (i) useInst(i); };
  $('#iFolder').onclick = async () => { const i = await api.folderInst(); if (i) addInst(i); };
  $('#iPack').onclick = async () => {
    say('Importing modpack… large packs can take a few minutes');
    try { const i = await api.importPack(); if (!i) return say('');
      await addInst(i); say(`Imported "${i.name}"` + (i.manual.length ? `. ${i.manual.length} mod(s) block third-party downloads, add them by hand: ${i.manual.join(', ')}` : '')); }
    catch (e) { say(clean(e.message), true); }
  };
  $('#iScan').onclick = async () => {
    const box = $('#scan'), found = await api.scan(); box.replaceChildren();
    if (!found.length) return say('No other launchers found in their default locations. Try Add folder.');
    say(`Found ${found.length} instance(s). Click Add to import.`);
    for (const f of found) box.append(h('div', { className: 'mod' },
      h('div', { className: 't', textContent: `${f.name} · ${f.launcher}` + (f.mc ? ` · ${f.loader || '?'} ${f.mc}` : '') }),
      h('button', { className: 'btn pri', textContent: 'Add', onclick: e => { addInst(f); e.target.closest('.mod').remove(); } })));
  };
  renderInst();
}

// ---------- init ----------
(async () => {
  S = await api.get(); $('#mc').value = S.mc; $('#loader').value = S.loader; $('#src').value = S.src; $('#cfKey').value = S.cfKey; keyVis(); $('#dir').value = S.dir; $('#user').value = S.chess;
  $('#go').onclick = search; $('#src').onchange = () => { keyVis(); search(); };
  $('#pack').onclick = async () => { S = await api.set({ mc: $('#mc').value.trim(), loader: $('#loader').value }); say('Installing performance pack…');
    try { const r = await api.pack(S); say(`Pack done: ${r.installed.length} files added.` + (r.skipped.length ? ' No build for this version: ' + r.skipped.join(', ') : '')); refreshInstalled(); }
    catch (e) { say(clean(e.message), true); } }; $('#q').onkeydown = e => e.key === 'Enter' && search();
  $('#pick').onclick = async () => { const d = await api.pick(); if (d) { S = await api.set({ dir: d }); $('#dir').value = d; refreshInstalled(); } };
  $('#openDir').onclick = () => api.open(S.dir);
  initInstances(); refreshInstalled(); draw(); search();
})();
