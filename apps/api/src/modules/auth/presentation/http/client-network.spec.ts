import { resolveClientNetwork } from './client-network';

const SECRET = 'a'.repeat(40);
const from = (headers: Record<string, string>, remoteAddress = '10.1.2.3') => resolveClientNetwork({ headers, socket: { remoteAddress } });

describe('resolveClientNetwork', () => {
  const before = process.env.WEB_PROXY_SECRET;
  beforeEach(() => void (process.env.WEB_PROXY_SECRET = SECRET));
  afterAll(() => {
    if (before === undefined) delete process.env.WEB_PROXY_SECRET;
    else process.env.WEB_PROXY_SECRET = before;
  });

  it('believes the forwarded address only with the secret', () => {
    expect(from({ 'x-forwarded-for': '203.0.113.7, 10.0.0.9', 'x-pulse-proxy-secret': SECRET })).toEqual({ ip: '203.0.113.7', verified: true });
    expect(from({ 'x-forwarded-for': '203.0.113.7' })).toEqual({ ip: null, verified: false });
    expect(from({ 'x-forwarded-for': '203.0.113.7', 'x-pulse-proxy-secret': 'wrong' })).toEqual({ ip: null, verified: false });
  });

  it('prefers the header only Vercel can set', () => {
    expect(from({ 'x-forwarded-for': '203.0.113.7', 'x-vercel-forwarded-for': '198.51.100.1', 'x-pulse-proxy-secret': SECRET }).ip).toBe('198.51.100.1');
  });

  it.each(['', 'short', '$WEB_PROXY_SECRET'])('never accepts the unset or weak secret "%s"', (weak) => {
    process.env.WEB_PROXY_SECRET = weak;
    expect(from({ 'x-forwarded-for': '203.0.113.7', 'x-pulse-proxy-secret': weak }).verified).toBe(false);
  });

  it('uses the connection when there is no proxy', () => {
    expect(from({}, '::ffff:203.0.113.7')).toEqual({ ip: '203.0.113.7', verified: true });
  });
});
