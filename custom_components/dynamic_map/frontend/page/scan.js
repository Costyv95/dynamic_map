import { sendFile } from './sendFile.js';

const $ = (id) => document.getElementById(id);
const mb = (bytes) => bytes < 1e9 ? `${Math.round(bytes / 1e6)} MB` : `${(bytes / 1e9).toFixed(1)} GB`;

function say(text, bad = false) {
    $('say').textContent = text;
    $('say').classList.toggle('bad', bad);
}

$('file').addEventListener('change', async () => {
    const file = $('file').files[0];
    if (!file) return;
    $('pick').classList.add('off');
    $('file').disabled = true;
    $('bar').hidden = false;
    let lock = null;
    try { lock = await navigator.wakeLock?.request('screen'); } catch { /* the page still works while the screen is on */ }
    try {
        const { scan } = await sendFile(file, {
            onProgress: (have) => { $('bar').value = have / file.size; say(`Sent ${mb(have)} of ${mb(file.size)}`); },
            onWait: () => say('Lost the connection. Trying again…'),
        });
        say(`Done: ${scan.seconds} seconds, ${scan.depth_frames} depth pictures. You can close this page.`);
    } catch (error) {
        say(`${error.message} Choose the file again to go on.`, true);
    } finally {
        lock?.release();
        $('pick').classList.remove('off');
        $('file').disabled = false;
        $('file').value = '';
    }
});
