// The player's progress as a short text or a file, so it can move to another phone or another address of the game.
const enc = new TextEncoder(), dec = new TextDecoder(), TAG = 'SARAB1-';
const through = async (bytes, T, way) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new T(way))).arrayBuffer());
const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const un64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
export const Keep = {
  lock: false, key: '', last: 0,
  // pictures in messages stay behind, everything else goes along
  async code(S) { const o = { ...S, msgs: (S.msgs || []).map(m => { const { pic, ...r } = m; return r; }), cars: Object.fromEntries(Object.entries(S.cars).filter(([, r]) => !r.temp)) }; return TAG + b64(await through(enc.encode(JSON.stringify(o)), CompressionStream, 'deflate-raw')); },
  async read(t) { const s = String(t).replace(/\s+/g, ''), i = s.indexOf(TAG); if (i < 0) throw 0; const o = JSON.parse(dec.decode(await through(un64(s.slice(i + TAG.length).replace(/[^A-Za-z0-9_-]/g, '')), DecompressionStream, 'deflate-raw'))); if (typeof o !== 'object' || typeof o.money !== 'number' || typeof o.cars !== 'object') throw 0; return o; },
  put(o) { this.lock = true; try { o ? localStorage.setItem(this.key, JSON.stringify(o)) : localStorage.removeItem(this.key); } catch { } location.reload(); },
  // the piece of the settings page: c has S, save, num, dl() (how a file is saved here, or null) and ago() (when it was last kept)
  page(L, c) {
    const d = el('div', 'set keep'), note = el('small', '', ''), b = el('div', 'chips'), box = el('textarea'), row = el('div', 'chips'), say = t => { note.textContent = t; }, S = c.S; box.dir = 'ltr'; box.rows = 3; box.spellcheck = false; box.setAttribute('aria-label', 'كود الحفظ'); d.append(el('span', '', 'حفظ التقدّم')); const btn = (t, f, m) => { const q = el('button', m ? 'main' : '', t); q.type = 'button'; q.onclick = () => { c.tap(); f(q); }; return q; }; const open = v => { box.hidden = row.hidden = !v; }; open(0);
    const idle = () => say(`بينحفظ لحاله كل شوي على هالجهاز. ${c.ago()}`); idle();
    b.append(btn('انسخ الكود', async () => { c.save(); let t; try { t = await this.code(S); } catch { say('هذا المتصفح ما بيقدر يطلّع كود.'); return; } let ok = false; try { await navigator.clipboard.writeText(t); ok = true; } catch { } box.value = t; box.readOnly = true; row.replaceChildren(); open(1); box.focus(); box.select(); if (!ok) try { ok = document.execCommand('copy'); } catch { } say(ok ? 'انتسخ. الصقه بأي جهاز ثاني من «عندي كود».' : 'حدّد الكود كله وانسخه، والصقه بالجهاز الثاني من «عندي كود».'); }),
      btn('عندي كود', () => { box.readOnly = false; box.value = ''; open(1); box.focus(); say('الصق الكود هون. بيحل محل تقدّمك الحالي على هالجهاز.'); row.replaceChildren(btn('رجّع هالتقدّم', async () => { let o; try { o = await this.read(box.value); } catch { say('الكود ناقص أو مش من سراب. تأكد إنك نسخته كله.'); return; } say(`تمام، ${c.num(o.money)} ريال و${Object.values(o.mine || {}).length} سيارة. لحظة…`); setTimeout(() => this.put(o), 700); }, 1), btn('ارجع', () => { open(0); idle(); })); }),
      ...(c.dl() ? [btn('ملف', async () => { c.save(); try { await c.dl().save({ filename: 'sarab-save.txt', data: new Blob([await this.code(S)], { type: 'text/plain' }) }); say('نزل ملف فيه الكود.'); } catch { say('ما زبط تنزيل الملف، جرّب «انسخ الكود».'); } })] : []),
      btn('ابدأ من الصفر', q => { if (q.dataset.y) { this.put(null); return; } q.dataset.y = 1; q.textContent = 'أكيد؟ بيروح كل شي'; setTimeout(() => { delete q.dataset.y; q.textContent = 'ابدأ من الصفر'; }, 4000); }));
    d.append(b, note, box, row); L.append(d); return d;
  },
};
