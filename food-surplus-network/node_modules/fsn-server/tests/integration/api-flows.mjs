const BASE = 'http://127.0.0.1:5000/api';
let token = '';
let pass = 0, fail = 0;
const log = (ok, name, extra='') => { (ok?pass++:fail++); console.log(`${ok?'PASS':'FAIL'}  ${name}${extra?' :: '+extra:''}`); };

async function call(method, path, body, { auth = true } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(auth && token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null; try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: res.status, data };
}

async function login(email) {
  const r = await call('POST', '/auth/login', { email, password: 'password123' }, { auth: false });
  if (r.status !== 200) throw new Error('login failed for ' + email + ': ' + JSON.stringify(r.data));
  token = r.data.token;
  return r.data.user;
}

// ---- 1. auth ----
const admin = await login('admin@foodsurplus.in');
log(admin.role === 'admin', 'ADMIN login', admin.name);
const me = await call('GET', '/auth/me');
log(me.status === 200 && me.data.user.email === 'admin@foodsurplus.in', 'GET /auth/me');
const lb = await call('GET', '/auth/leaderboard?limit=5');
log(lb.status === 200 && lb.data.leaderboard.length > 0, 'leaderboard', `${lb.data.leaderboard.length} rows`);
const bad = await call('POST', '/auth/login', { email: 'admin@foodsurplus.in', password: 'wrong' }, { auth: false });
log(bad.status === 401, 'rejects wrong password', String(bad.data?.error?.message));

// ---- 2. provider posts food ----
const provider = await login('provider@foodsurplus.in');
const nowIso = new Date(Date.now() - 20 * 60000).toISOString();
const create = await call('POST', '/listings', {
  title: 'E2E test veg pulao',
  description: 'Automated end-to-end check. 12 kg of freshly cooked pulao.',
  category: 'cooked', diet: 'veg', condition: 'fresh', packaging: 'loose',
  quantityKg: 12, servings: 30, safeForHours: 6, preparedAt: nowIso,
  lat: 12.9716, lng: 77.5946, address: 'Test Kitchen, Indiranagar', area: 'Indiranagar',
  photo: 'data:image/jpeg;base64,' + Buffer.from([0xff,0xd8,0xff,0xe0,0,0x10,0x4a,0x46,0x49,0x46,0,1,1,0,0,1,0,1,0,0,0xff,0xd9]).toString('base64'),
});
log(create.status === 201, 'POST /listings', create.data?.error?.message || `status ${create.data?.listing?.status}`);
const listingId = create.data.listing.id;

const browse = await call('GET', '/listings?category=cooked&sort=expiring');
log(browse.status === 200 && browse.data.listings.some(l => l.id === listingId), 'browse shows new listing', `${browse.data.total} total`);

// ---- 3. volunteer claims it ----
const volunteer = await login('volunteer@foodsurplus.in');
const claim = await call('POST', `/listings/${listingId}/claim`, {});
log(claim.status === 200 && claim.data.listing.status === 'claimed', 'claim listing', claim.data?.error?.message);
const doubleClaim = await call('POST', `/listings/${listingId}/claim`, {});
log(doubleClaim.status >= 400, 'double claim blocked', `${doubleClaim.status} ${doubleClaim.data?.error?.code}`);

// ---- 4. tracking ----
const trackPost = await call('POST', `/listings/${listingId}/track`, { lat: 12.975, lng: 77.60, accuracy: 18 });
log(trackPost.status === 200, 'POST /track', JSON.stringify(trackPost.data?.updates));
const trackGet = await call('GET', `/listings/${listingId}/track`);
log(trackGet.status === 200 && trackGet.data?.tracking?.last?.lat === 12.975, 'GET /track (claimer)', `live=${trackGet.data?.tracking?.live}`);
const trackOther = await (async () => { const t = token; await login('recipient@foodsurplus.in'); const r = await call('GET', `/listings/${listingId}/track`); token = t; return r; })();
log(trackOther.status === 403, 'tracking is private to other users', `${trackOther.status}`);

// ---- 5. provider marks collected ----
await login('provider@foodsurplus.in');
const trackAsProvider = await call('GET', `/listings/${listingId}/track`);
log(trackAsProvider.status === 200 && trackAsProvider.data?.claimer?.name, 'provider can watch the claimer', trackAsProvider.data?.claimer?.name);
const collect = await call('POST', `/listings/${listingId}/collect`, {});
log(collect.status === 200 && collect.data.listing.status === 'collected', 'collect listing', collect.data?.error?.message);

// ---- 6. reservation flow ----
const create2 = await call('POST', '/listings', {
  title: 'E2E reservation test dal', description: 'Reservation flow check.', category: 'cooked', diet: 'veg',
  quantityKg: 8, servings: 20, safeForHours: 6, preparedAt: new Date(Date.now() - 10*60000).toISOString(),
  lat: 12.98, lng: 77.61, address: 'Test Kitchen 2', area: 'Indiranagar',
  photo: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHB0gIC4nICIsIR0dKTsjLDcxNTU1ICs3QDo6N0QwN0A/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAv/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCwAA8A/9k=',
});
const listing2 = create2.data.listing.id;
await login('recipient@foodsurplus.in');
const reserve = await call('POST', `/listings/${listing2}/reserve`, { portions: 3 });
log(reserve.status === 201 && /^\d{6}$/.test(reserve.data.reservation.code), 'reserve portions + code', reserve.data.reservation?.code);
const overReserve = await call('POST', `/listings/${listing2}/reserve`, { portions: 50 });
log(overReserve.status >= 400, 'over-reservation blocked', `${overReserve.status} ${overReserve.data?.error?.code}`);
const dupReserve = await call('POST', `/listings/${listing2}/reserve`, { portions: 2 });
log(dupReserve.status >= 400, 'duplicate reservation blocked', `${dupReserve.status} ${dupReserve.data?.error?.code}`);
await login('provider@foodsurplus.in');
const verify = await call('POST', '/listings/verify-code', { code: reserve.data.reservation.code });
log(verify.status === 200 && verify.data.reservation.status === 'collected', 'verify pickup code', verify.data?.error?.message);

// ---- 7. stats ----
await login('admin@foodsurplus.in');
const stat = await call('GET', '/stats/monthly?months=6&scope=all');
const k = stat.data?.kpis || {};
log(stat.status === 200 && k.foodPosted?.value > 0 && k.rescueRate?.value >= 0, 'monthly stats', `posted=${k.foodPosted?.value} collected=${k.collected?.value} rescue=${k.rescueRate?.value}%`);
log(Array.isArray(stat.data?.series) && stat.data.series.length === 6, 'six-month series', `${stat.data?.series?.length}`);
log(typeof stat.data?.csv === 'string' && stat.data.csv.includes('Month,'), 'CSV export present', `${stat.data?.csv?.split('\n').length} lines`);
log(Array.isArray(stat.data?.claimMap), 'claim map rows', `${stat.data?.claimMap?.length}`);

await login('provider@foodsurplus.in');
const statMine = await call('GET', '/stats/monthly?months=3&scope=all');
const statOwn = await call('GET', '/stats/monthly?months=3&scope=mine');
log(statOwn.status === 200 && statOwn.data.kpis.foodPosted, 'provider sees own stats', `posted=${statOwn.data.kpis.foodPosted.value}`);
log(statMine.status === 403, 'provider cannot see platform-wide stats', `${statMine.status}`);

// ---- 8. needs ----
await login('citizen@foodsurplus.in');
const needCreate = await call('POST', '/needs', {
  title: 'E2E need report check',
  description: 'Family near the market has not eaten since morning.',
  peopleCount: 5, lat: 12.965, lng: 77.60, area: 'Jayanagar',
  photo: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHB0gIC4nICIsIR0dKTsjLDcxNTU1ICs3QDo6N0QwN0A/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAv/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCwAA8A/9k=',
});
log(needCreate.status === 201, 'report a need', needCreate.data?.error?.message || needCreate.data?.need?.urgency);
const needId = needCreate.data.need.id;
const board = await (async () => { await login('volunteer@foodsurplus.in'); return call('GET', '/needs?limit=10'); })();
log(board.status === 200 && board.data.needs.some(n => n.id === needId), 'needs board shows report', `${board.data.total}`);
const accept = await call('POST', `/needs/${needId}/accept`, {});
log(accept.status === 200 && accept.data.need.status === 'assigned', 'accept need');
const farDeliver = await call('POST', `/needs/${needId}/deliver`, {
  lat: 12.99, lng: 77.65, notes: 'too far', proofPhoto: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHB0gIC4nICIsIR0dKTsjLDcxNTU1ICs3QDo6N0QwN0A/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAv/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCwAA8A/9k=',
});
log(farDeliver.status === 400, 'proof radius enforced', `${farDeliver.status} ${farDeliver.data?.error?.code}`);
const deliver = await call('POST', `/needs/${needId}/deliver`, {
  lat: 12.9651, lng: 77.6001, notes: 'Delivered 5 meals', proofPhoto: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHB0gIC4nICIsIR0dKTsjLDcxNTU1ICs3QDo6N0QwN0A/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAv/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCwAA8A/9k=',
});
log(deliver.status === 200 && deliver.data.need.status === 'delivered', 'deliver with proof', `${deliver.data?.need?.proofDistanceMeters}m`);

// ---- 9. notifications ----
const notifs = await call('GET', '/notifications');
log(notifs.status === 200 && notifs.data.notifications.length > 0, 'notifications list', `${notifs.data.notifications.length} items, unread ${notifs.data.unread}`);
const unread = await call('GET', '/notifications/unread-count');
log(unread.status === 200 && typeof unread.data.unread === 'number', 'unread count', unread.data.unread);
const readAll = await call('POST', '/notifications/read-all', {});
log(readAll.status === 200, 'mark all read', JSON.stringify(readAll.data));

// ---- 10. assistant ----
const info = await call('GET', '/assistant/info');
log(info.status === 200 && info.data.name === 'Annapurna', 'assistant info', `${info.data.label}`);
const chatEn = await call('POST', '/assistant/chat', { message: 'What food is available near me?', language: 'en', history: [] });
log(chatEn.status === 200 && chatEn.data.reply?.length > 20 && chatEn.data.mode, 'chat (english)', `${chatEn.data.mode} · ${chatEn.data.reply.slice(0, 60).replace(/\n/g,' ')}…`);
const chatHi = await call('POST', '/assistant/chat', { message: 'कोई खाना क्लेम न करे तो क्या होगा?', language: 'hi', history: [] });
log(chatHi.status === 200 && chatHi.data.reply?.length > 20, 'chat (hindi)', chatHi.data.reply.slice(0, 50).replace(/\n/g,' '));
const chatKn = await call('POST', '/assistant/chat', { message: 'ನನ್ನ ಕೆಲಸಗಳು ಏನು?', language: 'kn', history: [] });
log(chatKn.status === 200 && chatKn.data.reply?.length > 20, 'chat (kannada)', chatKn.data.reply.slice(0, 50).replace(/\n/g,' '));
const chatHist = await call('POST', '/assistant/chat', { message: 'And how many portions?', language: 'en', history: [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'Hello!' }] });
log(chatHist.status === 200, 'chat accepts history');

// ---- 11. disposal ----
const disposal = await call('GET', '/disposal?status=all');
log(disposal.status === 200 && Array.isArray(disposal.data.disposals), 'disposal list', `${disposal.data.disposals?.length} records, overdue ${disposal.data.summary?.overdue}`);
log(disposal.data.hierarchy?.length === 5, 'hierarchy returned', disposal.data.hierarchy?.map(h=>h.method).join(' > '));

// ---- 12. community + admin ----
const community = await call('GET', '/community/overview');
log(community.status === 200 && Array.isArray(community.data.tasks), 'community overview', `${community.data.tasks?.length} tasks`);
await login('admin@foodsurplus.in');
const adminOv = await call('GET', '/admin/overview');
log(adminOv.status === 200 && adminOv.data.users.total > 30, 'admin overview', `${adminOv.data.users.total} users`);
const adminUsers = await call('GET', '/admin/users?limit=5');
log(adminUsers.status === 200 && adminUsers.data.users.length === 5, 'admin users list');
await login('volunteer@foodsurplus.in');
const forbidden = await call('GET', '/admin/overview');
log(forbidden.status === 403, 'admin route is server-protected', `${forbidden.status}`);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
