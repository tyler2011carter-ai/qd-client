const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os'), crypto = require('crypto');
const UA = 'BlockGambit/0.1 (personal launcher project)';
const MR = 'https://api.modrinth.com/v2';
const cfgFile = () => path.join(app.getPath('userData'), 'settings.json');
const defMods = () => process.platform === 'win32' ? path.join(process.env.APPDATA, '.minecraft', 'mods')
  : process.platform === 'darwin' ? path.join(os.homedir(), 'Library/Application Support/minecraft/mods')
  : path.join(os.homedir(), '.minecraft', 'mods');
const defaults = () => ({ dir: defMods(), mc: '1.20.1', loader: 'fabric', chess: '', src: 'modrinth', cfKey: '', instances: [] });
const load = () => { try { return { ...defaults(), ...JSON.parse(fs.readFileSync(cfgFile())) }; } catch { return defaults(); } };

async function getJson(url) {
  const r = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!r.ok) throw new Error(`${r.status} from ${new URL(url).host}`);
  return r.json();
}
async function download(url, dest, hash, algo = 'sha512') {
  const r = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!r.ok) throw new Error('Download failed: ' + r.status);
  const buf = Buffer.from(await r.arrayBuffer());
  if (hash && crypto.createHash(algo).update(buf).digest('hex') !== hash) throw new Error('Hash mismatch, file discarded');
  fs.writeFileSync(dest, buf);
}
async function latest(projectId, o) {
  const q = `loaders=${encodeURIComponent(JSON.stringify([o.loader]))}&game_versions=${encodeURIComponent(JSON.stringify([o.mc]))}`;
  return (await getJson(`${MR}/project/${projectId}/version?${q}`))[0];
}
async function install(v, o, seen, out) {
  if (!v || seen.has(v.project_id)) return;
  seen.add(v.project_id);
  const f = v.files.find(x => x.primary) || v.files[0];
  fs.mkdirSync(o.dir, { recursive: true });
  const dest = path.join(o.dir, f.filename);
  if (!fs.existsSync(dest)) await download(f.url, dest, f.hashes.sha512);
  out.push(f.filename);
  for (const d of v.dependencies || []) {
    if (d.dependency_type !== 'required') continue;
    const dv = d.version_id ? await getJson(`${MR}/version/${d.version_id}`) : d.project_id ? await latest(d.project_id, o) : null;
    await install(dv, o, seen, out);
  }
}

ipcMain.handle('json', (_, url) => getJson(url));
ipcMain.handle('settings:get', () => load());
ipcMain.handle('settings:set', (_, s) => { fs.writeFileSync(cfgFile(), JSON.stringify({ ...load(), ...s })); return load(); });
ipcMain.handle('pickFolder', async () => { const r = await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] }); return r.canceled ? null : r.filePaths[0]; });
ipcMain.handle('openFolder', (_, d) => { fs.mkdirSync(d, { recursive: true }); return shell.openPath(d); });
ipcMain.handle('listMods', (_, d) => { try { return fs.readdirSync(d).filter(f => f.endsWith('.jar')); } catch { return []; } });
ipcMain.handle('removeMod', (_, d, f) => fs.unlinkSync(path.join(d, path.basename(f))));
ipcMain.handle('install', async (_, o) => {
  const v = await latest(o.projectId, o);
  if (!v) throw new Error(`No ${o.loader} build for Minecraft ${o.mc}`);
  const out = []; await install(v, o, new Set(), out); return out;
});

// ---------- CurseForge ----------
const CF = 'https://api.curseforge.com/v1', LT = { forge: 1, fabric: 4, quilt: 5, neoforge: 6 };
async function cfGet(p) {
  const key = load().cfKey;
  if (!key) throw new Error('Paste your CurseForge API key first (free at console.curseforge.com)');
  const r = await fetch(CF + p, { headers: { 'x-api-key': key, Accept: 'application/json', 'User-Agent': UA } });
  if (!r.ok) throw new Error('CurseForge returned ' + r.status);
  return r.json();
}
async function cfInstall(id, o, seen, out) {
  if (seen.has(id)) return; seen.add(id);
  const files = (await cfGet(`/mods/${id}/files?gameVersion=${o.mc}&modLoaderType=${LT[o.loader]}&pageSize=10`)).data;
  const f = files.sort((a, b) => new Date(b.fileDate) - new Date(a.fileDate))[0];
  if (!f) throw new Error(`No ${o.loader} build for Minecraft ${o.mc}`);
  if (!f.downloadUrl) throw new Error(`${f.fileName}: the author blocks third-party downloads. Get it from its CurseForge page.`);
  fs.mkdirSync(o.dir, { recursive: true });
  const dest = path.join(o.dir, f.fileName), sha1 = (f.hashes.find(h => h.algo === 1) || {}).value;
  if (!fs.existsSync(dest)) await download(f.downloadUrl, dest, sha1, 'sha1');
  out.push(f.fileName);
  for (const d of f.dependencies.filter(d => d.relationType === 3)) { try { await cfInstall(d.modId, o, seen, out); } catch (e) { out.push('(dependency skipped: ' + e.message + ')'); } }
}
ipcMain.handle('cf:search', (_, q, o) => cfGet(`/mods/search?gameId=432&classId=6&pageSize=25&sortField=2&sortOrder=desc&gameVersion=${encodeURIComponent(o.mc)}&modLoaderType=${LT[o.loader]}&searchFilter=${encodeURIComponent(q)}`));
ipcMain.handle('cf:install', async (_, o) => { const out = []; await cfInstall(o.modId, o, new Set(), out); return out; });

// ---------- Performance pack (Modrinth) ----------
const PACK = {
  fabric: ['sodium', 'lithium', 'ferrite-core', 'modernfix', 'entityculling', 'immediatelyfast', 'krypton', 'dynamic-fps'],
  quilt: ['sodium', 'lithium', 'ferrite-core', 'modernfix', 'entityculling', 'dynamic-fps'],
  forge: ['embeddium', 'ferrite-core', 'modernfix', 'entityculling', 'dynamic-fps'],
  neoforge: ['sodium', 'ferrite-core', 'modernfix', 'entityculling', 'dynamic-fps']
};
ipcMain.handle('pack', async (_, o) => {
  const installed = [], skipped = [], seen = new Set();
  for (const slug of PACK[o.loader] || []) {
    try { const v = await latest(slug, o); if (!v) { skipped.push(slug); continue; } await install(v, o, seen, installed); }
    catch { skipped.push(slug); }
  }
  return { installed, skipped };
});

// ---------- Instances: scan other launchers, import packs, add folders ----------
const root = process.platform === 'win32' ? (process.env.APPDATA || path.join(os.homedir(), 'AppData/Roaming'))
  : process.platform === 'darwin' ? path.join(os.homedir(), 'Library/Application Support') : path.join(os.homedir(), '.local/share');
const subdirs = d => { try { return fs.readdirSync(d, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name); } catch { return []; } };
const readJson = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const safeJoin = (base, rel) => { const b = path.resolve(base), p = path.resolve(b, rel);
  if (!p.startsWith(b + path.sep)) throw new Error('Unsafe path inside pack'); return p; };
const LOADERS = ['neoforge', 'fabric', 'quilt', 'forge'];
const loaderOf = s => LOADERS.find(l => String(s || '').toLowerCase().startsWith(l)) || null;
const gameSub = d => ['minecraft', '.minecraft'].map(s => path.join(d, s)).find(fs.existsSync) || d;

ipcMain.handle('scan', () => {
  const found = [];
  const mr = path.join(root, 'ModrinthApp', 'profiles');
  for (const n of subdirs(mr)) found.push({ name: n, launcher: 'Modrinth App', dir: path.join(mr, n, 'mods') });
  const cf = path.join(os.homedir(), 'curseforge', 'minecraft', 'Instances');
  for (const n of subdirs(cf)) {
    const j = readJson(path.join(cf, n, 'minecraftinstance.json')) || {};
    found.push({ name: n, launcher: 'CurseForge', dir: path.join(cf, n, 'mods'), mc: j.gameVersion || null, loader: loaderOf(j.baseModLoader && j.baseModLoader.name) });
  }
  for (const L of ['PrismLauncher', 'MultiMC', 'PolyMC']) {
    const base = path.join(root, L, 'instances');
    for (const n of subdirs(base)) {
      const pack = readJson(path.join(base, n, 'mmc-pack.json')) || { components: [] };
      const uid = u => (pack.components.find(c => c.uid === u) || {}).version;
      const loader = uid('net.neoforged') ? 'neoforge' : uid('net.fabricmc.fabric-loader') ? 'fabric' : uid('org.quiltmc.quilt-loader') ? 'quilt' : uid('net.minecraftforge') ? 'forge' : null;
      found.push({ name: n, launcher: L, dir: path.join(gameSub(path.join(base, n)), 'mods'), mc: uid('net.minecraft') || null, loader });
    }
  }
  if (fs.existsSync(path.dirname(defMods()))) found.push({ name: 'Default .minecraft', launcher: 'Vanilla launcher', dir: defMods() });
  return found.filter(f => fs.existsSync(path.dirname(f.dir)));
});

ipcMain.handle('folderInst', async () => {
  const r = await dialog.showOpenDialog({ properties: ['openDirectory'] });
  if (r.canceled) return null;
  const d = r.filePaths[0];
  const mods = path.basename(d) === 'mods' ? d : [path.join(d, 'mods'), path.join(d, 'minecraft', 'mods'), path.join(d, '.minecraft', 'mods')].find(fs.existsSync) || path.join(d, 'mods');
  return { name: path.basename(path.dirname(mods)), launcher: 'Folder', dir: mods };
});

async function pool(items, n, fn) { const q = [...items]; await Promise.all(Array.from({ length: n }, async () => { while (q.length) await fn(q.shift()); })); }

ipcMain.handle('importPack', async () => {
  const r = await dialog.showOpenDialog({ filters: [{ name: 'Modpacks (.mrpack / CurseForge .zip)', extensions: ['mrpack', 'zip'] }], properties: ['openFile'] });
  if (r.canceled) return null;
  const AdmZip = require('adm-zip'), zip = new AdmZip(r.filePaths[0]);
  const mrIdx = zip.getEntry('modrinth.index.json'), cfIdx = zip.getEntry('manifest.json');
  if (!mrIdx && !cfIdx) throw new Error('Not a Modrinth .mrpack or CurseForge modpack zip');
  const manual = [];
  let name, mc, loader, overrides, jobs;
  if (mrIdx) {
    const x = JSON.parse(zip.readAsText(mrIdx)); name = x.name; mc = x.dependencies.minecraft;
    loader = loaderOf(Object.keys(x.dependencies).find(k => k !== 'minecraft')); overrides = ['overrides/', 'client-overrides/'];
    jobs = x.files.filter(f => !(f.env && f.env.client === 'unsupported')).map(f => ({ mr: f }));
  } else {
    const x = JSON.parse(zip.readAsText(cfIdx)); name = x.name; mc = x.minecraft.version;
    const ml = x.minecraft.modLoaders.find(l => l.primary) || x.minecraft.modLoaders[0]; loader = loaderOf(ml && ml.id);
    overrides = [(x.overrides || 'overrides') + '/']; jobs = x.files.map(f => ({ cf: f }));
  }
  const gameDir = path.join(app.getPath('userData'), 'instances', String(name).replace(/[^\w .-]/g, '_'));
  const mods = path.join(gameDir, 'mods'); fs.mkdirSync(mods, { recursive: true });
  for (const e of zip.getEntries()) {
    const pre = overrides.find(p => e.entryName.startsWith(p));
    if (!pre || e.isDirectory) continue;
    const dest = safeJoin(gameDir, e.entryName.slice(pre.length)); fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.writeFileSync(dest, e.getData());
  }
  await pool(jobs, 4, async j => {
    if (j.mr) { const dest = safeJoin(gameDir, j.mr.path); fs.mkdirSync(path.dirname(dest), { recursive: true });
      await download(j.mr.downloads[0], dest, j.mr.hashes.sha512); return; }
    const meta = (await cfGet(`/mods/${j.cf.projectID}/files/${j.cf.fileID}`)).data;
    if (!meta.downloadUrl) { manual.push(meta.fileName); return; }
    await download(meta.downloadUrl, path.join(mods, path.basename(meta.fileName)), (meta.hashes.find(h => h.algo === 1) || {}).value, 'sha1');
  });
  return { name, launcher: mrIdx ? 'Modrinth pack' : 'CurseForge pack', dir: mods, mc, loader, manual };
});

if (!app.requestSingleInstanceLock()) app.quit();
app.whenReady().then(() => {
  const w = new BrowserWindow({ width: 1100, height: 760, backgroundColor: '#14161a', show: false, icon: path.join(__dirname, 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js') } });
  w.setMenuBarVisibility(false); w.once('ready-to-show', () => w.show()); w.loadFile('index.html');
  app.on('second-instance', () => { if (w.isMinimized()) w.restore(); w.focus(); });
});
app.on('window-all-closed', () => app.quit());
