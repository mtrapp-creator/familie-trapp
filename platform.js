/* Family Life – Plattform-Schicht: Firebase statt Claude.
   Stellt window.claude.use('db' | 'user' | 'assets') bereit, damit die App unverändert läuft. */
(() => {
  const CFG = window.FIREBASE_CONFIG || {};
  const members = {};
  let ready = null, ctx = null;

  const store = {
    get(k) { try { return localStorage.getItem('fam.' + k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem('fam.' + k, v); } catch (e) {} }
  };

  const css = `
  #onb{position:fixed;inset:0;z-index:50;background:#1d2b53;color:#fff;display:flex;align-items:center;justify-content:center;padding:24px;
    padding-top:calc(24px + env(safe-area-inset-top));font:16px/1.5 Nunito,system-ui,sans-serif;overflow:auto}
  #onb form{width:min(420px,100%);display:grid;gap:14px}
  #onb .lg{display:flex;align-items:center;gap:14px;margin-bottom:6px}
  #onb svg{width:64px;height:64px;flex:none}
  #onb h1{margin:0;font-size:32px;line-height:1.05;font-weight:900}
  #onb p{margin:0;color:#c9d3f0}
  #onb label{display:grid;gap:6px;font-weight:800;font-size:15px;color:#ffcf3f}
  #onb input{min-height:52px;border-radius:14px;border:0;padding:0 16px;font:inherit;font-size:18px;color:#1d2b53;background:#fff}
  #onb .names{display:flex;flex-wrap:wrap;gap:8px}
  #onb .names button{min-height:44px;padding:0 16px;border-radius:999px;border:2px solid #3b4f86;background:transparent;color:#fff;font:inherit;font-weight:800;cursor:pointer}
  #onb .names button.on{background:#ffcf3f;border-color:#ffcf3f;color:#1d2b53}
  #onb .go{min-height:54px;border-radius:14px;border:0;background:#ffcf3f;color:#1d2b53;font:inherit;font-size:18px;font-weight:900;cursor:pointer}
  #onb .err{color:#ff8a8d;font-weight:800;min-height:1px}`;
  const LOGO = '<svg viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" rx="14" fill="#ffcf3f"/><path d="M9 23.5 22.2 11.3a2.6 2.6 0 0 1 3.6 0L39 23.5V36a4 4 0 0 1-4 4H13a4 4 0 0 1-4-4Z" fill="#1d2b53"/><circle cx="19" cy="24.5" r="3.6" fill="#fff"/><circle cx="29" cy="24.5" r="3.6" fill="#fff"/><circle cx="18.5" cy="33.6" r="2.8" fill="#4d86ff"/><circle cx="29.5" cy="33.6" r="2.8" fill="#ff5a5f"/><path d="M31.5 9.5h4v7" stroke="#1d2b53" stroke-width="3" fill="none" stroke-linecap="round"/></svg>';

  function ask(prefCode, prefName, msg) {
    return new Promise(resolve => {
      if (!document.getElementById('onbcss')) {
        const st = document.createElement('style'); st.id = 'onbcss'; st.textContent = css; document.head.appendChild(st);
      }
      const d = document.createElement('div'); d.id = 'onb';
      d.innerHTML = `<form autocomplete="off">
        <div class="lg">${LOGO}<h1>Family Life</h1></div>
        <p>Einmal einrichten – danach öffnet sich die App direkt.</p>
        <label>Familiencode<input name="code" required autocapitalize="off" spellcheck="false" placeholder="trapp-…"></label>
        <label>Wer bist du?<input name="name" required maxlength="24" placeholder="Dein Name"></label>
        <div class="err"></div>
        <button class="go" type="submit">Los geht's</button></form>`;
      document.body.appendChild(d);
      const f = d.querySelector('form'), ci = f.code, ni = f.name, err = d.querySelector('.err');
      ci.value = prefCode || ''; ni.value = prefName || ''; if (msg) err.textContent = msg;
      f.onsubmit = e => {
        e.preventDefault();
        const code = ci.value.trim().toLowerCase(), name = ni.value.trim().slice(0, 24);
        if (!/^[a-z0-9-]{8,40}$/.test(code)) { err.textContent = 'Bitte den Familiencode genau so eingeben, wie du ihn bekommen hast.'; return; }
        if (!name) { err.textContent = 'Bitte deinen Namen eingeben.'; return; }
        d.remove(); resolve({ code, name });
      };
      setTimeout(() => (ci.value ? ni : ci).focus(), 50);
    });
  }

  function fail(text) {
    const d = document.createElement('div'); d.id = 'onb';
    d.innerHTML = `<form><div class="lg">${LOGO}<h1>Family Life</h1></div><p></p></form>`;
    d.querySelector('p').textContent = text;
    if (!document.getElementById('onbcss')) { const st = document.createElement('style'); st.id = 'onbcss'; st.textContent = css; document.head.appendChild(st); }
    document.body.appendChild(d);
  }

  function pendingScreen(name, onReset) {
    if (!document.getElementById('onbcss')) { const st = document.createElement('style'); st.id = 'onbcss'; st.textContent = css; document.head.appendChild(st); }
    const d = document.createElement('div'); d.id = 'onb';
    d.innerHTML = `<form><div class="lg">${LOGO}<h1>Family Life</h1></div>
      <p class="pt"></p><p>Ein Familienmitglied, das die App schon nutzt, sieht jetzt auf der Startseite eine Anfrage und muss dieses Gerät einmal <b>freigeben</b>. Danach öffnet sich die App hier von selbst.</p>
      <button class="go" type="button">Name oder Code ändern</button></form>`;
    d.querySelector('.pt').textContent = 'Hallo ' + name + '! Dieses Gerät wartet auf Freigabe.';
    d.querySelector('.go').onclick = onReset;
    document.body.appendChild(d);
    return d;
  }

  async function toDataURL(blob) {
    return await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(blob); });
  }
  async function compress(blob) {
    // Firestore-Dokumente dürfen max. 1 MB groß sein -> Foto passend verkleinern
    let img; try { img = await createImageBitmap(blob); } catch (e) { return toDataURL(blob); }
    for (const [max, q] of [[1400, .8], [1200, .72], [1000, .65], [800, .6]]) {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const url = c.toDataURL('image/jpeg', q);
      if (url.length < 900000) return url;
    }
    throw { code: 'too_big' };
  }

  async function init() {
    if (!window.firebase || !CFG.apiKey) { fail('Die App ist noch nicht fertig eingerichtet. Bitte Michi fragen.'); return null; }
    firebase.initializeApp(CFG);
    const fs = firebase.firestore();
    try { await fs.enablePersistence({ synchronizeTabs: true }); } catch (e) {}
    let code = store.get('code'), name = store.get('name');
    if (!code || !name) { const r = await ask(code, name); code = r.code; name = r.name; store.set('code', code); store.set('name', name); }
    let uid;
    try { uid = (await firebase.auth().signInAnonymously()).user.uid; }
    catch (e) { fail('Anmeldung fehlgeschlagen. Bitte Internetverbindung prüfen und die App neu öffnen.'); return null; }
    const pre = 'fam/' + code + '/';
    const memRef = fs.doc(pre + 'members/' + uid);
    let mine = null, admin = false;
    try { const g = await memRef.get(); mine = g.exists ? g.data() : null; } catch (e) {}
    try {
      if (!mine) { await memRef.set({ name, at: Date.now(), approved: false }); mine = { name, approved: false }; }
      else if (mine.name !== name) await memRef.update({ name, at: Date.now() });
    } catch (e) {}
    try { admin = (await fs.doc(pre + 'admins/' + uid).get()).exists; } catch (e) {}
    if (!(mine && mine.approved === true) && !admin) {
      pendingScreen(name, async () => { store.set('name', ''); location.reload(); });
      memRef.onSnapshot(s => { const v = s.exists ? s.data() : null; if (v && v.approved === true) location.reload(); }, () => {});
      // Falls die App im Hintergrund war: beim Zurückkehren erneut prüfen
      const recheck = async () => { try { const g = await memRef.get({ source: 'server' }); if (g.exists && g.data().approved === true) location.reload(); } catch (e) {} };
      document.addEventListener('visibilitychange', () => { if (!document.hidden) recheck(); });
      setInterval(recheck, 15000);
      return null;
    }
    let memCb = null, memList = [];
    fs.collection(pre + 'members').onSnapshot(s => {
      memList = s.docs.map(d => { const v = d.data() || {}; members[d.id] = v.name || ''; return { uid: d.id, name: v.name || '', approved: v.approved === true, at: +v.at || 0 }; });
      if (memCb) memCb(memList);
    }, () => {});
    const db = { doc: p => fs.doc(pre + p), collection: p => fs.collection(pre + p) };
    const user = {
      id: async () => uid,
      me: async () => ({ id: uid, name }),
      can: async () => true, canEdit: async () => true, isOwner: async () => false,
      profiles: async ids => {
        const out = {};
        for (const i of ids) {
          if (!(i in members)) { try { const g = await fs.doc(pre + 'members/' + i).get(); members[i] = g.exists ? (g.data().name || '') : ''; } catch (e) { members[i] = ''; } }
          out[i] = { name: members[i] || '' };
        }
        return out;
      }
    };
    const assets = {
      upload: async blob => ({ id: 'p' + Date.now().toString(36), url: await compress(blob) }),
      delete: async () => {}
    };
    ctx = { db, user, assets, code, name, uid, fs, pre, admin, onMembers: cb => { memCb = cb; cb(memList); } };
    return ctx;
  }

  window.FAM = {
    info: () => ctx ? { name: ctx.name, code: ctx.code, uid: ctx.uid, admin: ctx.admin } : null,
    onMembers(cb) { if (ctx) ctx.onMembers(cb); },
    async approve(uid) { if (ctx) await ctx.fs.doc(ctx.pre + 'members/' + uid).update({ approved: true, approvedBy: ctx.uid }); },
    async reject(uid) { if (ctx) await ctx.fs.doc(ctx.pre + 'members/' + uid).delete(); },
    async rename() {
      if (!ctx) return;
      const r = await ask(ctx.code, ctx.name);
      store.set('name', r.name);
      if (r.code !== ctx.code) { store.set('code', r.code); location.reload(); return; }
      ctx.name = r.name;
      await ctx.fs.doc(ctx.pre + 'members/' + ctx.uid).update({ name: r.name, at: Date.now() });
      location.reload();
    },
    async importData(json) {
      if (!ctx) throw new Error('nicht bereit');
      const data = typeof json === 'string' ? JSON.parse(json) : json;
      let n = 0;
      for (const [col, docs] of Object.entries(data)) {
        if (!/^(events|items|plans|messages|settings)$/.test(col) || typeof docs !== 'object') continue;
        for (const [id, val] of Object.entries(docs)) {
          if (!/^[A-Za-z0-9_-]{1,60}$/.test(id) || typeof val !== 'object') continue;
          await ctx.fs.doc(ctx.pre + col + '/' + id).set(val); n++;
        }
      }
      return n;
    }
  };
  window.claude = {
    use: async n => {
      ready = ready || init();
      const r = await ready;
      if (!r) return null;
      return n === 'db' ? r.db : n === 'user' ? r.user : n === 'assets' ? r.assets : null;
    }
  };
})();
