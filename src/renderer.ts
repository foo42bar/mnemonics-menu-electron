declare global { interface Window { mnemo: any } }
type MenuItem = { name: string; enabled: boolean; submenu?: MenuItem[] };
type MenuMenu = { name: string; items: MenuItem[] };
type Dump = { app: string; menus: MenuMenu[]; error?: string };

let dump: Dump | null = null;
let pathStack: string[] = [];
let currentList: { list: {name: string; enabled: boolean; path: string[]}[], level: 'menus'|'items' } | null = null;
let mnemonicMap: Map<string, number> = new Map();
let fallbackMap: Map<string, number> = new Map();

window.addEventListener('keydown', onKey);
window.addEventListener('blur', () => window.mnemo.hide());
window.mnemo.onRefresh(async () => { pathStack = []; await refresh(); });

(async function init(){ await refresh(); })();

async function refresh(){ dump = await window.mnemo.dump(); mnemonicMap.clear(); fallbackMap.clear(); render(); }

function getCurrentList(){
  if(!dump) return { list: [], level: 'menus' as const };
  if (pathStack.length===0){
    return { list: dump.menus.map(m => ({ name: m.name, enabled: true, path: [m.name] })), level: 'menus' as const };
  }
  const top = dump.menus.find(m => m.name === pathStack[0]);
  if(!top) return { list: [], level: 'items' as const };
  let items: MenuItem[] = top.items; let p = [top.name];
  for (let i=1;i<pathStack.length;i++){
    const wanted = pathStack[i];
    const mi = items.find(it => it.name === wanted);
    if(!mi){ items=[]; break; }
    p.push(mi.name);
    items = mi.submenu || [];
  }
  const list = items.map(it => ({ name: it.name, enabled: it.enabled, path: p.concat([it.name]) }));
  return { list, level: 'items' as const };
}

function assignMnemonics(list: {name:string}[]){
  mnemonicMap.clear(); fallbackMap.clear(); const used = new Set<string>();
  list.forEach((it, idx) => {
    const chars = it.name.normalize('NFKD').replace(/[^A-Za-z0-9 ]/g, '');
    let assigned=false;
    if (chars.length){
      const first = chars[0].toLowerCase();
      if (/[a-z]/.test(first) && !used.has(first)){ mnemonicMap.set(first, idx); used.add(first); assigned=true; }
    }
    if(!assigned) fallbackMap.set(String(idx+1), idx);
  });
  list.forEach((it, idx) => {
    if (Array.from(mnemonicMap.values()).includes(idx)) return;
    const chars = it.name.normalize('NFKD');
    for (let i=0;i<chars.length;i++){
      const c = chars[i].toLowerCase();
      if (/[a-z]/.test(c) && !used.has(c)){ mnemonicMap.set(c, idx); used.add(c); return; }
    }
  });
}

function decorateLabel(name: string, target: string|null){
  if (!target) return esc(name);
  const idx = name.toLowerCase().indexOf(target);
  if (idx === -1) return esc(name);
  return esc(name.slice(0, idx)) + '<u>' + esc(name.slice(idx, idx+1)) + '</u>' + esc(name.slice(idx+1));
}

function render(){
  const pathDiv = document.getElementById('path')!;
  const menusDiv = document.getElementById('menus')!;
  const itemsDiv = document.getElementById('items')!;
  const footer = document.getElementById('footer')!;
  const cur = getCurrentList(); currentList = cur; assignMnemonics(cur.list);

  pathDiv.textContent = (dump?.app ? dump.app + ' – ' : '') + (pathStack.length ? pathStack.join(' ▸ ') : 'Menu Bar');

  function renderList(container: HTMLElement, list: {name:string;enabled:boolean;path:string[]}[]){
    container.innerHTML = '';
    list.forEach((it, idx) => {
      const div = document.createElement('div');
      div.className = 'item' + (it.enabled ? '' : ' disabled');
      let mLetter: string | null = null;
      for (const [k, v] of mnemonicMap){ if (v === idx){ mLetter = k; break; } }
      const label = document.createElement('div');
      label.className = 'label';
      label.innerHTML = decorateLabel(it.name, mLetter);
      const accel = document.createElement('span');
      accel.className = 'kbd';
      accel.textContent = mLetter ? mLetter.toUpperCase() : String(idx+1);
      div.appendChild(label);
      div.appendChild(accel);
      container.appendChild(div);
    });
  }

  if (cur.level === 'menus'){ renderList(menusDiv, cur.list); itemsDiv.innerHTML = ''; footer.textContent = 'Choose a top-level menu'; }
  else { renderList(itemsDiv, cur.list); menusDiv.innerHTML = ''; footer.textContent = 'Choose an item'; }
}

function onKey(ev: KeyboardEvent){
  if (ev.key === 'Escape'){ window.mnemo.hide(); ev.preventDefault(); return; }
  if (ev.key === 'ArrowLeft' || ev.key === 'Backspace'){ if (pathStack.length) pathStack.pop(); render(); ev.preventDefault(); return; }
  if (!currentList) return;
  const k = ev.key.toLowerCase();
  let idx: number | undefined = mnemonicMap.get(k);
  if (typeof idx !== 'number') idx = fallbackMap.get(ev.key);
  if (typeof idx === 'number'){
    const item = currentList.list[idx];
    if (!item) return;
    if (currentList.level === 'menus'){ pathStack = [item.name]; render(); ev.preventDefault(); return; }
    const willExpand = hasSubmenu(item.path);
    if (willExpand){ pathStack.push(item.name); render(); ev.preventDefault(); return; }
    if (!item.enabled) return;
    window.mnemo.click(item.path).then(() => window.mnemo.hide());
    ev.preventDefault();
  }
}

function hasSubmenu(path: string[]): boolean {
  if (!dump) return false;
  const top = dump.menus.find(m => m.name === path[0]);
  if (!top) return false;
  let items = top.items;
  for (let i=1;i<path.length;i++){
    const mi = items.find(it => it.name === path[i]);
    if (!mi) return false;
    if (i === path.length - 1) return !!mi.submenu;
    items = mi.submenu || [];
  }
  return false;
}

function esc(s: string){ return s.replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[c]!)); }
