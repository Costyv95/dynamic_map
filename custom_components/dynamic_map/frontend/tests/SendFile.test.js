import { describe, expect, it } from 'vitest';
import { sendFile } from '../page/sendFile.js';

const reply = (status, body) => ({ ok: status < 300, status, json: async () => body });

/** A server that keeps what it got; `trouble(n)` may break its n-th answer. */
function server(size, trouble = () => null) {
    const s = { got: 0, asked: [], calls: 0 };
    s.fetch = async (url, init) => {
        s.asked.push(url);
        const broken = trouble(s.calls++);
        if (init) {
            if (broken?.status) return reply(broken.status, { error: broken.error });
            const at = Number(new URLSearchParams(url.split('?')[1]).get('offset'));
            expect(at).toBe(s.got);
            s.got = at + init.body.size;
        }
        if (broken) throw new TypeError('Load failed');
        return reply(200, s.got === size ? { have: s.got, scan: { seconds: 9 } } : { have: s.got });
    };
    return s;
}
const file = (size) => Object.assign(new Blob([new Uint8Array(size)]), { name: 'Küche 1.zip' });

describe('sendFile', () => {
    it('sends every byte once, also when an answer is lost on the way', async () => {
        const size = 9 * 1024 * 1024, waits = [];
        const s = server(size, (n) => (n === 2 ? {} : null));
        const answer = await sendFile(file(size), { fetch: s.fetch, sleep: async (ms) => waits.push(ms) });
        expect(answer.scan.seconds).toBe(9);
        expect(s.got).toBe(size);
        expect(waits).toEqual([2000]);
        expect(s.asked[0]).toBe(`/scans/K_che%201.zip?size=${size}`);
    });

    it('stops at once with the server\'s reason when trying again changes nothing', async () => {
        const s = server(10, (n) => (n === 1 ? { status: 422, error: 'This zip holds no recording.' } : null));
        await expect(sendFile(file(10), { fetch: s.fetch, sleep: async () => {} })).rejects.toThrow('no recording');
        expect(s.calls).toBe(2);
    });

    it('gives up after a while without a connection', async () => {
        const s = server(10, () => ({}));
        await expect(sendFile(file(10), { fetch: s.fetch, sleep: async () => {} })).rejects.toThrow('Load failed');
        expect(s.calls).toBe(8);
    });
});
