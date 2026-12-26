import { describe, it, expect } from 'vitest';
import { findEntities } from '../editor/ui/EntityAutocomplete.js';

const ALL = [{ id: 'sensor.sofa_lamp_power', name: 'Sofa lamp power' }, { id: 'update.sofa_lamp', name: 'Sofa lamp firmware' }, { id: 'light.sofa', name: 'Sofa lamp' }, { id: 'light.desk', name: 'Desk lamp' }];

describe('finding an entity by what is typed', () => {
    it('takes any words of its name or id, and puts what belongs on a map first', () => {
        expect(findEntities(ALL, 'lamp sofa').map(e => e.id)).toEqual(['light.sofa', 'sensor.sofa_lamp_power', 'update.sofa_lamp']);
        expect(findEntities(ALL, 'light.d').map(e => e.id)).toEqual(['light.desk']);
        expect(findEntities(undefined, 'x')).toEqual([]);
    });
});
