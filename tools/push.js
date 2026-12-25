// Web Push without any package or outside service: RFC 8291 encryption + VAPID, straight to the phone maker's own push server.
// The code in the PUSH_KEY secret is made on the phone by the app: base64 of {v, sub:{endpoint, keys:{p256dh, auth}}, pub, prv}
const C = require('crypto');
const b64 = (b) => Buffer.from(b).toString('base64url'), un = (s) => Buffer.from(String(s), 'base64url');
const hkdf = (salt, ikm, info, n) => Buffer.from(C.hkdfSync('sha256', ikm, salt, info, n));
function encrypt(sub, text, test) {
  const ua = un(sub.keys.p256dh), auth = un(sub.keys.auth), e = C.createECDH('prime256v1'); if (test) e.setPrivateKey(test.prv); else e.generateKeys();
  const as = e.getPublicKey(), salt = test ? test.salt : C.randomBytes(16);
  const ikm = hkdf(auth, e.computeSecret(ua), Buffer.concat([Buffer.from('WebPush: info\0'), ua, as]), 32);
  const key = hkdf(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16), iv = hkdf(salt, ikm, Buffer.from('Content-Encoding: nonce\0'), 12);
  const c = C.createCipheriv('aes-128-gcm', key, iv), body = Buffer.concat([c.update(Buffer.concat([Buffer.from(text), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const head = Buffer.alloc(21); salt.copy(head, 0); head.writeUInt32BE(4096, 16); head[20] = as.length;
  return Buffer.concat([head, as, body]);
}
function vapid(endpoint, pub, prv) {
  const p = un(pub), key = C.createPrivateKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: b64(p.subarray(1, 33)), y: b64(p.subarray(33, 65)), d: prv } });
  const s = b64(JSON.stringify({ typ: 'JWT', alg: 'ES256' })) + '.' + b64(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 6 * 3600, sub: 'https://github.com' }));
  return `vapid t=${s}.${b64(C.sign('sha256', Buffer.from(s), { key, dsaEncoding: 'ieee-p1363' }))}, k=${pub}`;
}
/** every phone in the secret, one code per line; anything malformed is skipped */
function phones(secret) {
  return String(secret || '').split(/\s+/).filter(Boolean).map((x) => { try { const j = JSON.parse(Buffer.from(x, 'base64').toString()); return /^https:\/\/[a-z0-9.-]+\.(push\.apple\.com|googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)\//i.test(j.sub.endpoint) && un(j.pub).length === 65 && un(j.sub.keys.auth).length === 16 ? j : null; } catch { return null; } }).filter(Boolean);
}
const mark = (p) => C.createHash('sha256').update(p.sub.endpoint).digest('hex').slice(0, 10); // lets the app see that its phone is connected, reveals nothing
async function send(p, msg, ttl = 600) {
  try {
    const r = await fetch(p.sub.endpoint, { method: 'POST', headers: { 'content-type': 'application/octet-stream', 'content-encoding': 'aes128gcm', ttl: String(ttl), urgency: 'high', authorization: vapid(p.sub.endpoint, p.pub, p.prv) }, body: encrypt(p.sub, JSON.stringify(msg)), signal: AbortSignal.timeout(10000) });
    return r.status;
  } catch (e) { return 0; }
}
module.exports = { encrypt, vapid, phones, mark, send };
