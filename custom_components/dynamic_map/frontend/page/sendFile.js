const PIECE = 4 * 1024 * 1024;
const TRIES = 8;
const GIVE_UP = new Set([401, 403, 404, 413, 422, 507]);   // trying again changes nothing

/** Sends a file in pieces to the house app (house_app/scans.py), going on where an earlier try stopped. */
export async function sendFile(file, { onProgress = () => {}, onWait = () => {}, fetch = globalThis.fetch,
    sleep = (ms) => new Promise((done) => setTimeout(done, ms)) } = {}) {
    // Letters, digits and a few signs: what the server takes as a name.
    const name = file.name.replace(/[^\w .()-]/g, '_').replace(/^\W+/, '').slice(-90) || 'scan.zip';
    const url = `/scans/${encodeURIComponent(name)}?size=${file.size}`;
    let have = null;
    for (let failed = 0; ;) {
        try {
            const resp = have === null ? await fetch(url)
                : await fetch(`${url}&offset=${have}`, { method: 'POST', body: file.slice(have, have + PIECE) });
            const answer = await resp.json().catch(() => ({}));
            if (!resp.ok && resp.status !== 409) {
                const error = new Error(answer.error || (resp.status === 401 ? 'Your sign-in ended. Reload the page.' : `The server answered ${resp.status}.`));
                error.final = GIVE_UP.has(resp.status);
                throw error;
            }
            have = answer.have;
            failed = 0;
            onProgress(have);
            if (answer.scan) return answer;
        } catch (error) {
            if (error.final || ++failed >= TRIES) throw error;
            onWait();
            await sleep(Math.min(1000 * 2 ** failed, 15000));
            have = null;   // a piece may have arrived although its answer did not
        }
    }
}
