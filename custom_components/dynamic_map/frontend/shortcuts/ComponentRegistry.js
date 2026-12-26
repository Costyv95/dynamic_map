import { renderCircle } from './components/renderCircle.js';
import { renderRect } from './components/renderRect.js';
import { renderPill } from './components/renderPill.js';
import { renderIcon } from './components/renderIcon.js';
import { renderGlyph } from './components/renderGlyph.js';
import { renderImage } from './components/renderImage.js';
import { renderText } from './components/renderText.js';
import { renderGauge } from './components/renderGauge.js';
import { renderLinearBar } from './components/renderLinearBar.js';
import { renderBadge } from './components/renderBadge.js';
import { renderCurvedGauge } from './components/renderCurvedGauge.js';
import { renderLinePath } from './components/renderLinePath.js';
import { renderSelector } from './components/renderSelector.js';
import { renderAlarmClock } from './components/renderAlarmClock.js';
import { renderCalendarCard } from './components/renderCalendarCard.js';
import { renderTimeline } from './components/renderTimeline.js';
import { renderFurniture } from './components/renderFurniture.js';

export const ComponentRegistry = {
    circle: renderCircle,
    rect: renderRect,
    pill: renderPill,
    icon: renderIcon,
    glyph: renderGlyph,
    image: renderImage,
    text: renderText,
    progress_ring: renderGauge,
    linear_bar: renderLinearBar,
    badge: renderBadge,
    curved_gauge: renderCurvedGauge,
    line_path: renderLinePath,
    room_selector: renderSelector,
    alarm_clock: renderAlarmClock,
    calendar_card: renderCalendarCard,
    timeline: renderTimeline,
    furniture: renderFurniture
};

