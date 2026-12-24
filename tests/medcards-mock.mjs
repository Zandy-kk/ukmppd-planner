// Stand-in for Medcards on the local test server: sign-in, status, topics and misses, all invented and only in memory.
// Any email works; the password "wrong" is refused. Change it from the browser console, for example:
//   await fetch('/mock/set?done=100&due=0&finished=1')   down=1 → unreachable · code=401 → signed out
const TOPICS = Object.entries({
  bedah: ['Apendisitis akut|mcburney alvarado', 'Hernia inguinalis|direk indirek'], dv: ['Pemfigus vulgaris|nikolsky', 'Pemfigoid bulosa|tzanck'],
  endokrin: ['KAD|ketoasidosis insulin', 'Krisis tiroid|burch wartofsky'], forensik: ['Asfiksia|gantung jerat'], geh: ['Sirosis hepatis|child pugh', 'Varises esofagus|hematemesis'],
  hematologi: ['Anemia defisiensi besi|feritin TIBC'], ikm: ['Uji diagnostik|sensitivitas spesifisitas <b>NNT</b>'], 'infeksi-tropis': ['Demam tifoid|widal', 'DBD|dengue syok'],
  kardiologi: ['STEMI inferior|EKG II III aVF', 'Endokarditis infektif|duke'], mata: ['Glaukoma akut|sudut tertutup'], 'nefro-reumato': ['Glomerulonefritis akut pascastreptokokus (GNAPS)|streptokokus', 'Artritis gout|kolkisin asam urat', 'Sindrom nefrotik|proteinuria'],
  neurologi: ['GBS|guillain barre'], obgyn: ['Kehamilan ektopik (KET)|tuba kuldosentesis', 'Preeklampsia|MgSO4', 'Plasenta previa|perdarahan'], pediatri: ['Bronkiolitis|RSV'], psikiatri: ['Skizofrenia|waham halusinasi'], pulmonologi: ['TB paru|OAT rifampisin'], tht: ['OMSK|kolesteatoma', '<img src=x onerror=alert(1)>|escape test'],
}).flatMap(([deck, list]) => list.map((x) => { const [topic, words] = x.split('|'); return { id: `${deck}|${topic}`, deck, deckName: deck[0].toUpperCase() + deck.slice(1), topic, words, cards: 3 }; }));

const S = { done: 34, goal: 100, due: 18, newLeft: 12, finished: 0, streak: 12, togo: 0, day: '', down: 0, code: 0 };
const missed = new Map();
const today = () => new Date(Date.now() + 4 * 3600000).toISOString().slice(0, 10);

export async function mock(req, res, url) {
  const json = (code, body) => res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(body));
  let raw = ''; for await (const part of req) raw += part;
  const body = raw ? JSON.parse(raw) : {}; const p = url.pathname;
  if (p === '/mock/set') { for (const [k, v] of url.searchParams) S[k] = k === 'day' ? v : +v; return json(200, S); }
  if (p === '/mock/missed') return json(200, [...missed.values()]);
  if (p === '/mock/auth/v1/token') {
    if (body.password === 'wrong') return json(400, { code: 'invalid_credentials', error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
    if (S.code === 401 && url.searchParams.get('grant_type') === 'refresh_token') return json(400, { msg: 'Invalid Refresh Token' });
    const user = { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', email: body.email || 'test@example.test' };
    return json(200, { access_token: 'mock.mock.mock', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'mock', user });
  }
  if (p.startsWith('/mock/auth/')) return json(200, {});
  if (S.down) return req.socket.destroy();
  if (S.code) return json(S.code, { error: 'mock error' });
  if (req.headers.authorization !== 'Bearer mock.mock.mock') return json(401, { error: 'sign in' });
  if (p === '/mock/api/planner') return json(200, { day: S.day || today(), done: S.done, goal: S.goal, due: S.due, newLeft: S.newLeft, minutes: 31.5, finished: !!S.finished, streak: { current: S.streak, todayCounts: S.togo === 0, cardsToGo: S.togo, restoresLeft: 2 } });
  if (p === '/mock/api/planner/topics') return json(200, TOPICS);
  if (p === '/mock/api/planner/missed' && req.method === 'POST') {
    (body.remove || []).forEach((x) => missed.delete(`${x.on}|${x.topic}`)); (body.add || []).forEach((x) => missed.set(`${x.on}|${x.topic}`, x));
    return json(200, { ok: true });
  }
  return json(404, { error: 'not found' });
}
