import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildEditButton, closeEditor } from '../card/EditButton.js';

describe('the edit button', () => {
    let card;
    const pencil = () => card.topLeftUI.querySelector('.dm-edit-btn');
    beforeEach(() => {
        card = document.body.appendChild(document.createElement('div'));
        Object.assign(card, { className: 'themed', topLeftUI: document.createElement('div'), activeFloor: 2, _hass: {}, _editorUrl: '../dynamic-map-panel.js' });
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });
    afterEach(() => { document.body.innerHTML = ''; vi.restoreAllMocks(); });

    it('is there only when the host has an editor for this person, once', () => {
        buildEditButton(card); buildEditButton(card);
        expect(card.topLeftUI.querySelectorAll('.dm-edit-btn').length).toBe(1);
        card._editorUrl = null; buildEditButton(card);
        expect(card.topLeftUI.children.length).toBe(0);
    });

    it('opens the editor in the card\'s place, on its floor and in its theme, and closes it again', async () => {
        const made = document.createElement('section'), create = document.createElement.bind(document);
        card._editorUrl = 'data:text/javascript,';
        buildEditButton(card);
        vi.spyOn(document, 'createElement').mockImplementation(tag => (tag === 'dynamic-map-panel' ? made : create(tag)));
        const told = [];
        card.addEventListener('dm-editing', e => told.push(e.detail.open));
        pencil().click(); pencil().click();
        await vi.waitFor(() => expect(card.nextSibling).toBe(made));
        expect(made).toMatchObject({ floor: 2, hosted: true, hass: card._hass, className: 'themed' });
        expect(card.style.display).toBe('none');
        made.dispatchEvent(new CustomEvent('dm-close'));
        expect([card.style.display, made.isConnected]).toEqual(['', false]);
        closeEditor(card);
        expect(told).toEqual([true, false]);
    });

    it('says so when the editor did not load, and can be tapped again', async () => {
        card._editorUrl = 'data:text/javascript,throw 1';
        buildEditButton(card);
        pencil().click();
        await vi.waitFor(() => expect(pencil().title).toContain('did not load'));
        expect([pencil().disabled, card.style.display]).toEqual([false, '']);
    });
});
