/**
 * SHA-256 of bytes, as hex: the version of a house file. In plain JS because
 * browsers give crypto.subtle to https pages only, and Home Assistant is on http.
 */
const K = new Uint32Array(64), H0 = new Uint32Array(8);
for (let n = 2, i = 0; i < 64; n++) {
    let prime = true;
    for (let d = 2; d * d <= n && prime; d++) prime = n % d !== 0;
    if (!prime) continue;
    if (i < 8) H0[i] = (Math.sqrt(n) % 1) * 2 ** 32;
    K[i++] = (Math.cbrt(n) % 1) * 2 ** 32;
}
const rotr = (x, n) => (x >>> n) | (x << (32 - n));

export function sha256(bytes) {
    const size = ((bytes.length + 8) >> 6) + 1, data = new Uint8Array(size * 64), view = new DataView(data.buffer);
    data.set(bytes);
    data[bytes.length] = 0x80;
    view.setUint32(data.length - 8, Math.floor(bytes.length / 2 ** 29));
    view.setUint32(data.length - 4, bytes.length << 3);
    const h = H0.slice(), w = new Uint32Array(64);
    for (let block = 0; block < data.length; block += 64) {
        for (let i = 0; i < 16; i++) w[i] = view.getUint32(block + i * 4);
        for (let i = 16; i < 64; i++) {
            const a = w[i - 15], b = w[i - 2];
            w[i] = w[i - 16] + (rotr(a, 7) ^ rotr(a, 18) ^ (a >>> 3)) + w[i - 7] + (rotr(b, 17) ^ rotr(b, 19) ^ (b >>> 10));
        }
        const v = h.slice();
        for (let i = 0; i < 64; i++) {
            const t1 = v[7] + (rotr(v[4], 6) ^ rotr(v[4], 11) ^ rotr(v[4], 25)) + ((v[4] & v[5]) ^ (~v[4] & v[6])) + K[i] + w[i];
            const t2 = (rotr(v[0], 2) ^ rotr(v[0], 13) ^ rotr(v[0], 22)) + ((v[0] & v[1]) ^ (v[0] & v[2]) ^ (v[1] & v[2]));
            v.copyWithin(1, 0, 7);
            v[4] += t1;
            v[0] = t1 + t2;
        }
        for (let i = 0; i < 8; i++) h[i] += v[i];
    }
    return [...h].map(x => x.toString(16).padStart(8, '0')).join('');
}
