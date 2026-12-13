/**
 * Reloads the floor when a map data file changes on the server (#4873): an
 * editor save in another tab, or Niffty adding a shortcut. The integration
 * pushes one message per save:
 *
 *   dynamic_map/data/subscribe  ->  { revision: '<boot>-<n>', filename }
 *
 * The first message only sets the revision seen. A later one with a new
 * revision reloads; loadData keeps the drawn floor unless the files differ.
 * An older integration doesn't know the command: it fails quietly.
 */

export const DATA_SUBSCRIBE = { type: 'dynamic_map/data/subscribe' };

/** Subscribe once per connection; `set hass` calls this on every tick. */
export function watchData(host, hass) {
    const conn = hass && hass.connection;
    if (host._dataWatch || !conn || typeof conn.subscribeMessage !== 'function') return;
    host._dataWatch = Promise.resolve()
        .then(() => conn.subscribeMessage((msg) => onData(host, msg), DATA_SUBSCRIBE))
        .catch(() => null);
}

export function onData(host, msg) {
    const rev = msg && msg.revision;
    if (!rev) return;
    const seen = host._dataRevision;
    host._dataRevision = rev;
    // A restart starts a new revision: the first message on a fresh connection
    // after an older one reloads too, so a save made while offline shows.
    if (seen && seen !== rev && typeof host.loadData === 'function') host.loadData();
}

/** Drop the subscription; the next `set hass` subscribes again. */
export function unwatchData(host) {
    const watch = host._dataWatch;
    host._dataWatch = null;
    if (watch) watch.then((unsub) => { if (typeof unsub === 'function') unsub(); }).catch(() => {});
}
