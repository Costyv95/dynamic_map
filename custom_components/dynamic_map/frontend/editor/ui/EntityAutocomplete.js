import { TYPE_FOR } from '../../shared/DeviceBadge.js';

const MOST = 60;
/** What people put on a map comes before what Home Assistant keeps for itself. */
const rank = ({ id }) => { const domain = id.split('.')[0]; return TYPE_FOR[domain] ? (domain === 'binary_sensor' ? 1 : 0) : domain === 'sensor' ? 1 : 2; };

/** Entities whose id or name has every word of `text`, the likely ones first. */
export function findEntities(entities, text) {
    const words = text.toLowerCase().split(/\s+/).filter(Boolean);
    return (entities || []).filter(({ id, name }) => { const all = `${id} ${name}`.toLowerCase(); return words.every(w => all.includes(w)); })
        .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)).slice(0, MOST);
}

/** A text input for an entity: what is typed finds entities by name or id, in a list under the field. Returns the element to place. */
export function setupAutocomplete(input, getEntities) {
    if (!input) return null;
    const list = document.createElement('div'), wrapper = document.createElement('div');
    list.className = 'dm-found';
    list.hidden = true;
    wrapper.className = 'dm-finder';
    if (input.parentNode) input.parentNode.insertBefore(wrapper, input);
    wrapper.append(input, list);
    const line = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
    const show = () => {
        const found = findEntities(getEntities(), input.value);
        list.hidden = !found.length || (found.length === 1 && found[0].id === input.value);
        list.replaceChildren(...found.map(({ id, name }) => {
            const item = document.createElement('button');
            item.type = 'button';
            item.append(line('span', name), ...(name === id ? [] : [line('small', id)]));
            item.onclick = () => {
                input.value = id;
                input.dispatchEvent(new Event('input', { bubbles: true }));
                input.dispatchEvent(new Event('change', { bubbles: true }));
                list.hidden = true;
            };
            return item;
        }));
    };
    input.addEventListener('input', show);
    input.addEventListener('focus', () => { if (!input.value) show(); });
    list.addEventListener('mousedown', e => e.preventDefault());   // the field keeps the focus, so the list stays for the click
    wrapper.addEventListener('focusout', (e) => { if (!wrapper.contains(e.relatedTarget)) list.hidden = true; });
    return wrapper;
}

/** Fill the shared entity datalist. */
export function fillEntityDatalist(entities, root = document) {
    const entityList = root.getElementById ? root.getElementById('entityList') : root.querySelector('#entityList');
    if (entityList) entityList.innerHTML = entities.map(ent => `<option value="${ent.id}"></option>`).join('');
}
