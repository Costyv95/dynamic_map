import { describe, it, expect, vi } from 'vitest';
import { DATA_SUBSCRIBE, onData, unwatchData, watchData } from '../shared/DataWatch.js';

function hassWithFeed() {
    const feed = { push: null, unsub: vi.fn() };
    const subscribeMessage = vi.fn(async (cb, msg) => { feed.push = cb; feed.msg = msg; return feed.unsub; });
    return { hass: { connection: { subscribeMessage } }, feed, subscribeMessage };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('DataWatch', () => {
    it('subscribes once and reloads only on a new revision', async () => {
        const host = { loadData: vi.fn() };
        const { hass, feed, subscribeMessage } = hassWithFeed();
        watchData(host, hass);
        watchData(host, hass);
        await flush();
        expect(subscribeMessage).toHaveBeenCalledTimes(1);
        expect(feed.msg).toEqual(DATA_SUBSCRIBE);
        feed.push({ revision: '100-0', filename: null });
        expect(host.loadData).not.toHaveBeenCalled();
        feed.push({ revision: '100-0', filename: null });
        expect(host.loadData).not.toHaveBeenCalled();
        feed.push({ revision: '100-1', filename: 'shortcuts_floor2.json' });
        expect(host.loadData).toHaveBeenCalledTimes(1);
    });

    it('reloads after a restart gives a new boot revision', () => {
        const host = { loadData: vi.fn(), _dataRevision: '100-4' };
        onData(host, { revision: '200-0', filename: null });
        expect(host.loadData).toHaveBeenCalledTimes(1);
    });

    it('ignores messages without a revision', () => {
        const host = { loadData: vi.fn(), _dataRevision: '1-0' };
        onData(host, {});
        onData(host, null);
        expect(host.loadData).not.toHaveBeenCalled();
        expect(host._dataRevision).toBe('1-0');
    });

    it('fails quietly on an integration without the command and unsubscribes on detach', async () => {
        const host = {};
        const failing = { connection: { subscribeMessage: vi.fn(async () => { throw new Error('unknown_command'); }) } };
        watchData(host, failing);
        await flush();
        unwatchData(host);
        const { hass, feed } = hassWithFeed();
        watchData(host, hass);
        await flush();
        unwatchData(host);
        await flush();
        expect(feed.unsub).toHaveBeenCalledTimes(1);
        expect(host._dataWatch).toBeNull();
    });
});
