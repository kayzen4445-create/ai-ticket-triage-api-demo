import http from 'node:http';
import crypto from 'node:crypto';

const ROUTES = [
  { queue: 'authentication', owner: 'identity-team', terms: ['login', 'password', '2fa', 'locked out'] },
  { queue: 'billing', owner: 'billing-team', terms: ['invoice', 'charged', 'refund', 'payment', 'billing'] },
  { queue: 'bug', owner: 'engineering-on-call', terms: ['error', 'bug', 'broken', 'crash', 'exception'] }
];
const URGENT = ['outage', 'security', 'data loss', 'production down', 'cannot access'];

export function triageTicket(ticket) {
  if (!ticket || typeof ticket !== 'object') throw new TypeError('ticket must be an object');
  const text = [ticket.title, ticket.description].filter(Boolean).join(' ').toLowerCase();
  if (!text.trim()) throw new TypeError('ticket needs a title or description');
  const ranked = ROUTES.map((route) => ({ route, hits: route.terms.filter((term) => text.includes(term)) }))
    .sort((a, b) => b.hits.length - a.hits.length);
  const best = ranked[0].hits.length ? ranked[0] : { route: { queue: 'general', owner: 'support-triage' }, hits: [] };
  const urgent = URGENT.filter((term) => text.includes(term));
  const confidence = Math.min(0.95, 0.45 + best.hits.length * 0.2 + urgent.length * 0.1);
  return {
    ticketId: ticket.id || null,
    queue: best.route.queue,
    owner: best.route.owner,
    priority: urgent.length ? 'urgent' : best.hits.length > 1 ? 'high' : best.hits.length ? 'normal' : 'low',
    confidence: Number(confidence.toFixed(2)),
    reasons: [...urgent, ...best.hits],
    reviewRequired: confidence < 0.65 || urgent.length > 0
  };
}

export function verifySignature(payload, signature, secret) {
  if (!secret || !signature) return false;
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  const actual = Buffer.from(signature, 'hex');
  const expectedBuffer = Buffer.from(expected, 'hex');
  return actual.length === expectedBuffer.length && crypto.timingSafeEqual(actual, expectedBuffer);
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(data));
}

async function readBody(req) {
  const chunks = []; let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > 65536) throw new Error('body too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export function createServer({ webhookSecret = process.env.WEBHOOK_SECRET } = {}) {
  return http.createServer(async (req, res) => {
    try {
      if (req.method === 'GET' && req.url === '/health') return sendJson(res, 200, { ok: true, service: 'ai-ticket-triage-demo' });
      if (req.method === 'POST' && req.url === '/v1/tickets/triage') return sendJson(res, 200, { decision: triageTicket(JSON.parse(await readBody(req))) });
      if (req.method === 'POST' && req.url === '/v1/webhooks/ticket') {
        const raw = await readBody(req);
        if (!verifySignature(raw, req.headers['x-webhook-signature'], webhookSecret)) return sendJson(res, 401, { error: 'invalid webhook signature' });
        return sendJson(res, 202, { accepted: true, decision: triageTicket(JSON.parse(raw)) });
      }
      return sendJson(res, 404, { error: 'route not found' });
    } catch (error) {
      return sendJson(res, error instanceof SyntaxError || error instanceof TypeError ? 400 : 413, { error: error.message });
    }
  });
}

if (process.argv[1] && process.argv[1].endsWith('server.js')) {
  createServer().listen(Number(process.env.PORT || 3000), () => console.log('Listening on http://localhost:3000'));
}
