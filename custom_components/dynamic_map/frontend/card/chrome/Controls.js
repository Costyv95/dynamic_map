import { buildSearch } from '../Search.js';
import { buildFloorTabs } from './FloorTabs.js';
import { buildMenu } from './Menu.js';
import { buildModeTabs } from './ModeTabs.js';
import { buildOutsideBar } from './OutsideBar.js';
import { buildQuickActions } from './QuickActions.js';

/** Fill the frame's rows (Frame.js) with the controls. */
export function buildControls(host) {
    buildFloorTabs(host);
    buildOutsideBar(host);
    buildSearch(host);
    buildMenu(host);
    buildModeTabs(host);
    buildQuickActions(host);
}
