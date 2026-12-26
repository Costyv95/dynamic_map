import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { buildMenu, refreshMenu } from '../card/chrome/Menu.js';
import { closeEditor } from '../card/Editing.js';
import { buildFrame } from '../card/chrome/Frame.js';

let card;
const menu = () => card.renderRoot.querySelector('.dm-menu');
const toggle = () => card.frame.tools.querySelector('.dm-menu-btn').click();
const row = (text) => [...menu().querySelectorAll('button')].find(b => b.textContent.includes(text));

beforeEach(() => {
    localStorage.clear();
    card = document.body.appendChild(document.createElement('div'));
    Object.assign(card, {
        className: 'themed', renderRoot: card.appendChild(document.createElement('div')), config: {}, activeFloor: 2, _hass: {},
        _editorUrl: 'data:text/javascript,', rotationMode: 'auto', calculateAutoCrop: vi.fn(), loadData: vi.fn()
    });
    buildFrame(card);
    buildMenu(card);
    vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => { document.body.innerHTML = ''; vi.restoreAllMocks(); });

describe('the menu', () => {
    it('opens and closes from its button, on Escape and on a tap elsewhere', () => {
        toggle(); expect(menu()).not.toBeNull();
        toggle(); expect(menu()).toBeNull();
        toggle(); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); expect(menu()).toBeNull();
        toggle(); menu().dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true })); expect(menu()).not.toBeNull();
        document.body.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true })); expect(menu()).toBeNull();
    });

    it('turns the map and marks how it lies, without closing', () => {
        toggle();
        row('Tall').click();
        expect([card.rotationMode, card.calculateAutoCrop.mock.calls.length]).toEqual(['vertical', 1]);
        expect([row('Tall'), row('To fit')].map(b => b.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
    });

    it('offers calibrating to an admin only, and not where the host says no', () => {
        const offered = (user, config = {}) => {
            Object.assign(card, { config, _hass: { user, callWS: vi.fn() } });
            toggle();
            const there = !!row('Calibrate');
            toggle();
            return there;
        };
        expect([offered({ is_admin: true }), offered({ is_admin: false }), offered({ is_admin: true }, { calibrate: false })]).toEqual([true, false, false]);
    });
});

describe('editing from the menu', () => {
    it('is offered only while the host has an editor for this person, also in an open menu', () => {
        toggle();
        expect(row('Edit the map')).toBeTruthy();
        card._editorUrl = null;
        refreshMenu(card);
        expect(row('Edit the map')).toBeUndefined();
    });

    it("opens the editor in the card's place, on its floor and in its theme, and closes it again", async () => {
        const made = document.createElement('section'), create = document.createElement.bind(document);
        vi.spyOn(document, 'createElement').mockImplementation(tag => (tag === 'dynamic-map-panel' ? made : create(tag)));
        const told = [];
        card.addEventListener('dm-editing', e => told.push(e.detail.open));
        toggle();
        row('Edit the map').click(); row('Edit the map').click();
        await vi.waitFor(() => expect(card.nextSibling).toBe(made));
        expect(made).toMatchObject({ floor: 2, hosted: true, hass: card._hass, className: 'themed' });
        await vi.waitFor(() => expect([card.style.display, menu()]).toEqual(['none', null]));
        made.dispatchEvent(new CustomEvent('dm-close'));
        expect([card.style.display, made.isConnected]).toEqual(['', false]);
        closeEditor(card);
        expect(told).toEqual([true, false]);
    });

    it('offers a scan only to who may edit, where the host films or has a page for it', () => {
        const offered = (host) => { Object.assign(card, { _editorUrl: 'x', scan: null, scanPage: undefined }, host); refreshMenu(card); return !!row('Scan a room'); };
        toggle();
        expect([offered({}), offered({ scan: {} }), offered({ scanPage: '/scan' }), offered({ scan: {}, _editorUrl: null })]).toEqual([false, true, true, false]);
    });

    it('opens the editor just for the scan where the host films', async () => {
        const made = document.createElement('section'), create = document.createElement.bind(document);
        vi.spyOn(document, 'createElement').mockImplementation(tag => (tag === 'dynamic-map-panel' ? made : create(tag)));
        card.scan = {};
        toggle();
        row('Scan a room').click();
        await vi.waitFor(() => expect(card.nextSibling).toBe(made));
        expect(made).toMatchObject({ scan: card.scan, scanning: true });
    });

    it('says so when the editor did not load, and can be tapped again', async () => {
        card._editorUrl = 'data:text/javascript,throw 1';
        toggle();
        row('Edit the map').click();
        await vi.waitFor(() => expect(row('did not load')).toBeTruthy());
        expect([row('did not load').disabled, card.style.display]).toEqual([false, '']);
    });
});
