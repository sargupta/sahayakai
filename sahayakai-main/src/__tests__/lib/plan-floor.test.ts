import { applyPlanFloor } from '@/lib/plan-utils';

describe('applyPlanFloor (PLAN_FLOOR pilot lift)', () => {
    it('lifts Free to the floor', () => {
        expect(applyPlanFloor('free', 'pro')).toBe('pro');
    });

    it('never lowers a paid tier', () => {
        expect(applyPlanFloor('gold', 'pro')).toBe('gold');
        expect(applyPlanFloor('premium', 'pro')).toBe('premium');
        expect(applyPlanFloor('pro', 'pro')).toBe('pro');
    });

    it('changes nothing when the floor is unset, empty or unknown', () => {
        expect(applyPlanFloor('free', undefined)).toBe('free');
        expect(applyPlanFloor('free', '')).toBe('free');
        expect(applyPlanFloor('free', 'platinum')).toBe('free');
    });

    it('accepts a padded or upper-case floor', () => {
        expect(applyPlanFloor('free', ' PRO ')).toBe('pro');
    });
});
