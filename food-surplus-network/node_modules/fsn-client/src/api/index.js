import { http } from './client.js';

/* ------------------------------------------------------------------ auth */
export const authApi = {
  register: (payload) => http.post('/auth/register', payload, { auth: false }),
  login: (payload) => http.post('/auth/login', payload, { auth: false }),
  me: (opts) => http.get('/auth/me', opts),
  updateMe: (payload) => http.patch('/auth/me', payload),
  leaderboard: (query) => http.get('/auth/leaderboard', { query }),
};

/* -------------------------------------------------------------- listings */
export const listingApi = {
  browse: (query, opts) => http.get('/listings', { query, ...opts }),
  mine: (query) => http.get('/listings/mine', { query }),
  get: (id, opts) => http.get(`/listings/${id}`, opts),
  create: (payload) => http.post('/listings', payload),
  update: (id, payload) => http.patch(`/listings/${id}`, payload),
  remove: (id) => http.del(`/listings/${id}`),
  claim: (id) => http.post(`/listings/${id}/claim`, {}),
  unclaim: (id) => http.post(`/listings/${id}/unclaim`, {}),
  collect: (id) => http.post(`/listings/${id}/collect`, {}),
  track: (id, opts) => http.get(`/listings/${id}/track`, opts),
  sendPosition: (id, payload) => http.post(`/listings/${id}/track`, payload),
  reserve: (id, portions) => http.post(`/listings/${id}/reserve`, { portions }),
  claims: (query) => http.get('/listings/claims', { query }),
  reservations: (query) => http.get('/listings/reservations', { query }),
  cancelReservation: (id) => http.post(`/listings/reservations/${id}/cancel`, {}),
  reservationsFor: (id) => http.get(`/listings/${id}/reservations`),
  verifyCode: (listingId, code) => http.post(`/listings/${id}/verify-code`, { code }),
  verifyCodeGlobal: (code) => http.post('/listings/verify-code', { code }),
};

/* ------------------------------------------------------------------ needs */
export const needApi = {
  create: (payload) => http.post('/needs', payload),
  board: (query, opts) => http.get('/needs', { query, ...opts }),
  mine: () => http.get('/needs/mine'),
  get: (id, opts) => http.get(`/needs/${id}`, opts),
  accept: (id) => http.post(`/needs/${id}/accept`, {}),
  deliver: (id, payload) => http.post(`/needs/${id}/deliver`, payload),
  flag: (id, reason) => http.post(`/needs/${id}/flag`, { reason }),
  close: (id) => http.post(`/needs/${id}/close`, {}),
  remove: (id) => http.del(`/needs/${id}`),
};

/* ---------------------------------------------------------- notifications */
export const notifApi = {
  list: (query, opts) => http.get('/notifications', { query, ...opts }),
  unread: (opts) => http.get('/notifications/unread-count', opts),
  readAll: () => http.post('/notifications/read-all', {}),
  read: (id) => http.post(`/notifications/${id}/read`, {}),
};

/* ------------------------------------------------------------------ stats */
export const statsApi = {
  public: (opts) => http.get('/stats/public', { auth: false, ...opts }),
  monthly: (query, opts) => http.get('/stats/monthly', { query, ...opts }),
};

/* --------------------------------------------------------------- disposal */
export const disposalApi = {
  list: (query, opts) => http.get('/disposal', { query, ...opts }),
  complete: (id, notes) => http.post(`/disposal/${id}/complete`, { notes }),
};

/* -------------------------------------------------------------- assistant */
export const assistantApi = {
  info: (language, opts) => http.get('/assistant/info', { query: { language }, ...opts }),
  chat: (payload) => http.post('/assistant/chat', payload),
};

/* -------------------------------------------------------------- community */
export const communityApi = {
  overview: (query, opts) => http.get('/community/overview', { query, ...opts }),
  acceptTask: (id) => http.post(`/community/animal-feeding/${id}/accept`, {}),
  completeTask: (id, payload) => http.post(`/community/animal-feeding/${id}/complete`, payload || {}),
  partnerships: () => http.get('/community/partnerships'),
  requestPartnership: (payload) => http.post('/community/partnerships', payload),
  reviewPartnership: (id, status) => http.patch(`/community/partnerships/${id}`, { status }),
};

/* ------------------------------------------------------------------ admin */
export const adminApi = {
  overview: (opts) => http.get('/admin/overview', opts),
  users: (query) => http.get('/admin/users', { query }),
  updateUser: (id, payload) => http.patch(`/admin/users/${id}`, payload),
  flaggedNeeds: () => http.get('/admin/needs/flagged'),
  reviewNeed: (id, action, note) => http.post(`/admin/needs/${id}/review`, { action, note: note || '' }),
};

/* ----------------------------------------------------------------- health */
export const healthApi = {
  check: (opts) => http.get('/health', { auth: false, ...opts }),
};
