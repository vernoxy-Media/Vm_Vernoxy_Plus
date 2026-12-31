/**
 * A small copy of the WhatsApp Cloud API of Meta for tests. The token "good-token" and the app secret "good-secret" work.
 * A number that ends with 000 is refused, 001 has stopped marketing messages, and for 002 the connection breaks.
 * It keeps what it gets, and nothing leaves the computer. `POST /_webhook` sends a signed update to the app, as Meta does.
 * As a program: node test/helpers/fake-whatsapp.cjs 2527 http://127.0.0.1:3177/api/v1/whatsapp/webhook
 */
const http = require('http');
const { createHmac } = require('crypto');

const PHONE = '1065403522', WABA = '2159012345', APP = '7788990011';

function startFakeWhatsApp(port = 0, webhook = '') {
  const calls = [];
  const templates = {};
  let n = 0;
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', async () => {
      const raw = Buffer.concat(chunks);
      const url = new URL(req.url, 'http://x');
      const path = url.pathname.slice(1);
      const auth = req.headers.authorization ?? '';
      const json = (req.headers['content-type'] ?? '').startsWith('application/json') && raw.length ? JSON.parse(raw.toString('utf8')) : null;
      const answer = (body, status = 200) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
      const fail = (code, message, status = 400) => answer({ error: { message, code, type: 'OAuthException' } }, status);

      if (path === '_calls') return answer(calls);
      if (path === '_webhook') {
        const body = JSON.stringify(json);
        const r = await fetch(webhook, { method: 'POST', headers: { 'content-type': 'application/json', 'x-hub-signature-256': sign(body) }, body });
        return answer({ status: r.status });
      }
      if (path === 'debug_token') {
        if (auth !== `Bearer ${APP}|good-secret`) return fail(190, 'Invalid OAuth access token signature.');
        const token = url.searchParams.get('input_token');
        return answer({ data: { is_valid: token.startsWith('good-token'), app_id: APP, expires_at: 0, scopes: token === 'good-token-less' ? ['whatsapp_business_messaging'] : ['whatsapp_business_messaging', 'whatsapp_business_management'] } });
      }
      if (!/^(Bearer|OAuth) good-token$/.test(auth)) return fail(190, 'Error validating access token: Session has expired', 401);
      calls.push({ method: req.method, path, json, raw: json ? null : raw.toString('latin1').slice(0, 2000) });
      if (path === PHONE) return answer({ id: PHONE, display_phone_number: '+91 90000 11111', verified_name: 'Shree Test Co' });
      if (path === `${WABA}/phone_numbers`) return answer({ data: [{ id: PHONE }] });
      if (path === `${WABA}/subscribed_apps`) return answer({ success: true });
      if (path === `${APP}/uploads`) return answer({ id: 'upload:abc' });
      if (path === 'upload:abc') return auth.startsWith('OAuth') && req.headers.file_offset === '0' ? answer({ h: '4::handle' }) : fail(100, 'Bad upload');
      if (path === `${WABA}/message_templates`) {
        if (json.components.some((c) => /refuse me/.test(c.text ?? ''))) return fail(100, 'Invalid parameter');
        const id = String(Date.now()) + ++n;
        templates[id] = { status: 'PENDING', rejected_reason: 'NONE' };
        return answer({ id, status: 'PENDING', category: 'MARKETING' });
      }
      if (templates[path]) {
        // For the browser test: asking again means that Meta has decided
        templates[path].status = 'APPROVED';
        return answer({ id: path, ...templates[path] });
      }
      if (path === `${PHONE}/media`) return answer({ id: `media-${++n}` });
      if (path === `${PHONE}/messages`) {
        if (json.to.endsWith('000')) return fail(131026, 'Message undeliverable');
        if (json.to.endsWith('001')) return fail(131050, 'User has stopped marketing messages');
        if (json.to.endsWith('002')) return req.socket.destroy();
        return answer({ messaging_product: 'whatsapp', contacts: [{ input: json.to, wa_id: json.to }], messages: [{ id: `wamid.${Date.now()}${++n}` }] });
      }
      return fail(100, `Unsupported request: ${path}`);
    });
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve({ port: server.address().port, calls, close: () => server.close() })));
}

const sign = (body, secret = 'good-secret') => `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
const change = (field, value, waba = WABA) => ({ object: 'whatsapp_business_account', entry: [{ id: waba, changes: [{ field, value: { messaging_product: 'whatsapp', metadata: { display_phone_number: '919000011111', phone_number_id: PHONE }, ...value } }] }] });

module.exports = { startFakeWhatsApp, sign, change, PHONE, WABA, APP };
if (require.main === module) startFakeWhatsApp(Number(process.argv[2] || 2527), process.argv[3]).then((s) => console.log(`fake WhatsApp on ${s.port}`));
