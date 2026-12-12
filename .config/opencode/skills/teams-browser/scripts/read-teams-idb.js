(async () => {
  const CFG = __CONFIG__;

  const norm = (id) => {
    if (!id || !id.includes('@unq.gbl.spaces')) return id;
    const m = id.match(/^19:([0-9a-f-]+)_([0-9a-f-]+)@unq\.gbl\.spaces$/i);
    return m ? '19:' + [m[1], m[2]].sort().join('_') + '@unq.gbl.spaces' : id;
  };

  const decode = (t) => t
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => { try { return String.fromCodePoint(parseInt(h, 16)); } catch { return ''; } })
    .replace(/&#(\d+);/g, (_, d) => { try { return String.fromCodePoint(+d); } catch { return ''; } })
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');

  const toText = (h) => {
    let t = String(h || '');
    for (let i = 0; i < 4; i++) { const x = decode(t); if (x === t) break; t = x; }
    t = t.replace(/<blockquote[\s\S]*?<\/blockquote>/gi, ' ')
         .replace(/<br\s*\/?>/gi, ' ')
         .replace(/<\/(p|div|li|tr|h[1-6])>/gi, ' ')
         .replace(/<[^>]+>/g, '');
    return t.replace(/\s+/g, ' ').trim();
  };

  const wordMatch = (haystack, q) => {
    if (!q) return true;
    const escaped = q.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp('(^|[^a-z0-9])' + escaped + '([^a-z0-9]|$)', 'i').test((haystack || '').toLowerCase());
  };

  const dbs = await indexedDB.databases();
  const findDb = (re) => (dbs.find(d => re.test(d.name)) || {}).name;
  const rcName = findDb(/replychain-manager/i);
  const cvName = findDb(/conversation-manager/i);
  const msName = findDb(/messaging-slice-manager/i);
  if (!rcName || !cvName) return { error: 'Teams local store not found. Open Teams, wait for it to load, and retry.' };

  const open = (n) => new Promise((res, rej) => { const q = indexedDB.open(n); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  const getAll = (db, s) => new Promise((res, rej) => { const q = db.transaction(s, 'readonly').objectStore(s).getAll(); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });

  const cv = await open(cvName);
  const convs = await getAll(cv, 'conversations').catch(() => []);
  cv.close();
  const rc = await open(rcName);
  const chains = await getAll(rc, 'replychains-2').catch(() => getAll(rc, 'replychains'));
  rc.close();

  const groups = {};
  for (const ch of chains) {
    const k = norm(ch.conversationId);
    if (!k || !ch.messageMap) continue;
    const g = groups[k] || (groups[k] = { count: 0, last: 0, msgs: [] });
    for (const m of Object.values(ch.messageMap)) {
      g.count++;
      g.msgs.push(m);
      g.last = Math.max(g.last, m.originalArrivalTime || 0);
    }
  }

  const titleOf = (c) => (c.threadProperties && c.threadProperties.topic) ||
    (c.chatTitle && (c.chatTitle.longTitle || c.chatTitle.shortTitle)) || c.id;
  const peopleOf = (c) => (c.chatTitle && c.chatTitle.longTitle) || '';
  const typeOf = (c) => c.type || '';

  const readHorizon = (c) => {
    const raw = (c.properties && c.properties.consumptionhorizon) || '';
    const parts = String(raw).split(';').map(Number).filter(n => n > 0);
    return parts.length > 1 ? parts[1] : 0;
  };

  const unreadOf = (c) => {
    const g = groups[norm(c.id)];
    if (!g) return 0;
    const h = readHorizon(c);
    if (!h) return 0;
    let n = 0;
    for (const m of g.msgs) if ((m.originalArrivalTime || 0) > h && !m.isSentByCurrentUser) n++;
    return n;
  };

  const chatRow = (c) => {
    const k = norm(c.id);
    const g = groups[k];
    const lm = c.lastMessage;
    return {
      id: c.id,
      title: titleOf(c),
      participants: peopleOf(c),
      type: typeOf(c),
      cached: g ? g.count : 0,
      unread: unreadOf(c),
      lastAt: new Date((lm && lm.originalArrivalTime) || (g && g.last) || c.lastMessageTimeUtc || 0).toISOString(),
      preview: toText(lm && lm.content).slice(0, 80),
    };
  };

  const pickChat = (c) => {
    if (CFG.id) {
      const n = norm(CFG.id);
      return c.find(x => x.id === CFG.id || norm(x.id) === n);
    }
    if (!CFG.chat) return null;
    const q = String(CFG.chat);
    const exact = c.find(x => titleOf(x).toLowerCase() === q.toLowerCase() || peopleOf(x).toLowerCase() === q.toLowerCase());
    if (exact) return exact;
    const hits = c.filter(x => wordMatch(titleOf(x), q) || wordMatch(peopleOf(x), q));
    hits.sort((a, b) => peopleOf(a).split(',').length - peopleOf(b).split(',').length);
    return hits[0] || null;
  };

  const sinceMs = () => {
    if (!CFG.since) return 0;
    const t = typeof CFG.since === 'number' ? CFG.since : Date.parse(CFG.since);
    return isNaN(t) ? 0 : t;
  };

  const byLast = (a, b) => (b.lastAt || '').localeCompare(a.lastAt || '');

  const mode = CFG.mode || 'chats';

  if (mode === 'chats' || mode === 'unread' || mode === 'threads') {
    let rows = convs.map(chatRow);
    if (mode === 'chats') rows = rows.filter(r => wordMatch(r.title, CFG.query) || wordMatch(r.participants, CFG.query));
    if (mode === 'unread') rows = rows.filter(r => r.unread > 0);
    if (mode === 'threads') rows = rows.filter(r => r.type !== 'Chat' && r.type !== 'Thread' && !String(r.id).startsWith('48:'));
    rows.sort(mode === 'unread' ? (a, b) => b.unread - a.unread || byLast(a, b) : byLast);
    return { chatCount: convs.length, chainCount: chains.length, chats: rows.slice(0, CFG.limit || 20) };
  }

  if (mode === 'messages') {
    const c = pickChat(convs);
    if (!c) return { error: 'Chat not found in the local store.', query: CFG.chat || CFG.id };
    const g = groups[norm(c.id)];
    const from = sinceMs();
    const all = (g ? g.msgs : [])
      .filter(m => (m.originalArrivalTime || 0) >= from)
      .sort((a, b) => (a.originalArrivalTime || 0) - (b.originalArrivalTime || 0));
    return {
      id: c.id,
      title: titleOf(c),
      participants: peopleOf(c),
      total: all.length,
      messages: all.slice(-(CFG.limit || 20)).map(m => ({
        from: m.imDisplayName || '?',
        me: !!m.isSentByCurrentUser,
        at: new Date(m.originalArrivalTime || 0).toISOString(),
        text: toText(m.content).slice(0, CFG.maxChars || 1000),
      })),
    };
  }

  if (mode === 'search') {
    const from = sinceMs();
    const targets = CFG.chat || CFG.id ? [pickChat(convs)].filter(Boolean) : convs;
    const out = [];
    for (const c of targets) {
      const g = groups[norm(c.id)];
      if (!g) continue;
      for (const m of g.msgs) {
        if ((m.originalArrivalTime || 0) < from) continue;
        const text = toText(m.content);
        if (!wordMatch(text, CFG.query)) continue;
        out.push({ chat: titleOf(c), id: c.id, from: m.imDisplayName || '?', at: new Date(m.originalArrivalTime || 0).toISOString(), text: text.slice(0, CFG.maxChars || 300) });
        if (out.length >= (CFG.limit || 50) * 4) break;
      }
    }
    out.sort((a, b) => (b.at || '').localeCompare(a.at || ''));
    return { matches: out.length, results: out.slice(0, CFG.limit || 50) };
  }

  if (mode === 'mentions') {
    if (!msName) return { error: 'Mentions store not found.' };
    const db = await open(msName);
    const meta = await getAll(db, 'mentions-metadata-items').catch(() => []);
    db.close();
    const titleById = {};
    for (const c of convs) titleById[c.id] = titleOf(c);
    const lookup = (convId, id) => {
      const g = groups[norm(convId)];
      if (!g) return null;
      return g.msgs.find(m => String(m.id) === String(id) || String(m.originalArrivalTime) === String(id)) || null;
    };
    const onlyUnread = !CFG.all;
    const rows = meta
      .filter(x => !onlyUnread || x.isRead === false)
      .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
      .slice(0, CFG.limit || 50)
      .map(x => {
        const cid = x.sourceThreadId || '';
        const m = lookup(cid, x.messageId) || lookup(cid, x.sourceMessageId);
        return {
          chat: titleById[cid] || cid,
          id: cid,
          from: m ? (m.imDisplayName || '?') : '?',
          at: new Date(x.timestamp || (m && m.originalArrivalTime) || 0).toISOString(),
          read: x.isRead !== false,
          text: m ? toText(m.content).slice(0, CFG.maxChars || 300) : '',
        };
      });
    return { unreadOnly: onlyUnread, mentions: rows };
  }

  return { error: 'Unknown mode: ' + mode };
})()
