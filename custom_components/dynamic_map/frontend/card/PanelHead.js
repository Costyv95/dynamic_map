import { icon } from '../shared/Icons.js';

/** The room panel's top line, the same for a room, its chores and the house-wide lists: a title, a small count, Close last. */
export function panelHead(title, count, onClose, ...actions) {
    const head = document.createElement('div');
    head.className = 'dm-rp-head';
    head.innerHTML = `<span class="dm-rp-title"></span><span class="dm-rp-count"></span><button class="dm-rp-close" aria-label="Close" title="Close">${icon('close', 20)}</button>`;
    head.querySelector('.dm-rp-title').textContent = title;
    head.querySelector('.dm-rp-count').textContent = count;
    const close = head.querySelector('.dm-rp-close');
    close.addEventListener('click', (e) => { e.stopPropagation(); onClose(); });
    close.before(...actions);
    return head;
}
