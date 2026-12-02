// Small helpers shared by the routes.
// A per-visitor brake on the routes that create Stripe objects, so a script can't flood the
// test account. In memory, so per instance: a brake, not a wall (like the plan limit).
const hits = new Map();
export function tooMany(req, name, perHour) {
  if (!perHour) return false;
  const ip = String(req?.headers?.['x-forwarded-for'] || '').split(',')[0].trim();
  if (!ip) return false; // local runs and tests have no forwarded address
  const key = `${name}:${ip}`, hourAgo = Date.now() - 3600e3;
  const t = (hits.get(key) || []).filter((x) => x > hourAgo);
  if (t.length >= perHour) return true;
  t.push(Date.now());
  hits.set(key, t);
  if (hits.size > 5000) hits.clear();
  return false;
}

export function post(handler, { name = '', perHour = 0 } = {}) {
  return async (req, res) => {
    if (req.method !== 'POST') return res.status(405).json({ error: 'POST only.' });
    if (tooMany(req, name, perHour)) return res.status(429).json({ error: 'That’s a lot of tries in an hour. Give it a little while.' });
    try {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
      return res.status(200).json(await handler(body, req));
    } catch (e) {
      return res.status(e.status || 400).json({ error: e.message || 'Something went wrong.' });
    }
  };
}
export const fail = (msg, status = 400) => Object.assign(new Error(msg), { status });
// The server's own date (UTC). Good enough for "is the party still ahead?".
export const serverToday = () => new Date().toISOString().slice(0, 10);
export const isoDate = (s) => (typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null);
