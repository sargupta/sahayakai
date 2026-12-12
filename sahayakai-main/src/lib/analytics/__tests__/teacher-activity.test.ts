/**
 * Gates for the Impact Dashboard "Your activity" summary.
 *
 * Classes of bug these catch:
 *   - UTC bucketing: work done in the Indian evening counted on the next day
 *     (any timestamp after 18:30 UTC). Every bucket must be IST.
 *   - Raw call-status reads: a call stuck at `initiated` shown as "In progress"
 *     forever. Outcomes must come from the reconciled reader.
 *   - Totals that don't add up: donut slices, trend points and heatmap cells
 *     must all sum to the headline counts.
 */

import { reconcileCallStatus } from '@/lib/attendance/reconcile-call-status';
import { parseRangeDays, resourceGroupFor, summarizeTeacherActivity } from '../teacher-activity';

// 2026-11-29 12:00 IST (06:30 UTC), a Sunday.
const NOW = Date.parse('2026-11-29T06:30:00Z');

describe('summarizeTeacherActivity', () => {
    it('buckets an Indian-evening resource on its IST day and hour, not UTC', () => {
        // 2026-11-27 20:00 UTC = 2026-11-28 01:30 IST (Saturday)
        const s = summarizeTeacherActivity({
            content: [{ createdAt: new Date('2026-11-27T20:00:00Z'), type: 'lesson-plan' }],
            calls: [],
            rangeDays: 7,
            nowMs: NOW,
        });
        const day = s.trend.daily.find((p) => p.count > 0);
        expect(day?.date).toBe('2026-11-28');
        expect(s.heatmap[5][1]).toBe(1); // Saturday (Mon=0), 1 am IST
        expect(s.to).toBe('2026-11-29');
        expect(s.trend.daily).toHaveLength(7);
    });

    it('counts the previous period separately and reports the change', () => {
        const s = summarizeTeacherActivity({
            content: [
                { createdAt: new Date('2026-11-28T05:00:00Z'), type: 'quiz' },
                { createdAt: new Date('2026-11-27T05:00:00Z'), type: 'quiz' },
                { createdAt: new Date('2026-11-26T05:00:00Z'), type: 'visual-aid' },
                { createdAt: new Date('2026-11-18T05:00:00Z'), type: 'quiz' },
                { createdAt: new Date('2026-11-17T05:00:00Z'), type: 'quiz' },
            ],
            calls: [],
            rangeDays: 7,
            nowMs: NOW,
        });
        expect(s.resources.total).toBe(3);
        expect(s.resources.previousTotal).toBe(2);
        expect(s.resources.changePct).toBe(50);
        expect(s.resources.byGroup).toEqual({ 'lesson-plan': 0, assessment: 2, 'teaching-aid': 1, other: 0 });
    });

    it('has no change % when the previous period was empty (no divide-by-zero)', () => {
        const s = summarizeTeacherActivity({
            content: [{ createdAt: new Date('2026-11-28T05:00:00Z'), type: 'quiz' }],
            calls: [],
            rangeDays: 30,
            nowMs: NOW,
        });
        expect(s.resources.changePct).toBeNull();
    });

    it('reads call outcomes through the reconciled reader', () => {
        const calls = [
            { createdAt: '2026-11-28T05:00:00Z', updatedAt: '2026-11-28T05:01:00Z', callStatus: 'completed' },
            { createdAt: '2026-11-28T05:00:00Z', updatedAt: '2026-11-28T05:01:00Z', callStatus: 'completed', engineFailure: true },
            { createdAt: '2026-11-28T05:00:00Z', updatedAt: '2026-11-28T05:00:00Z', callStatus: 'initiated' }, // stale
            { createdAt: '2026-11-29T06:25:00Z', updatedAt: '2026-11-29T06:25:00Z', callStatus: 'ringing' },
            { createdAt: '2026-11-28T05:00:00Z', callStatus: 'busy' },
            { createdAt: '2026-11-28T05:00:00Z', callStatus: 'manual' },
        ];
        const s = summarizeTeacherActivity({ content: [], calls, rangeDays: 7, nowMs: NOW });
        // Cross-check every row against the reader itself.
        const expected = { connected: 0, notReached: 0, inProgress: 0, whatsapp: 0 };
        for (const c of calls) {
            const st = reconcileCallStatus(c, NOW);
            if (st === 'completed') expected.connected++;
            else if (st === 'manual') expected.whatsapp++;
            else if (st === 'initiated' || st === 'ringing' || st === 'in_progress') expected.inProgress++;
            else expected.notReached++;
        }
        expect(s.calls).toEqual({ total: 6, ...expected });
        expect(s.calls).toEqual({ total: 6, connected: 1, notReached: 3, inProgress: 1, whatsapp: 1 });
    });

    it('keeps every view consistent with the headline totals', () => {
        const content = Array.from({ length: 40 }, (_, i) => ({
            createdAt: new Date(NOW - i * 17 * 3_600_000),
            type: ['lesson-plan', 'quiz', 'visual-aid', 'instant-answer'][i % 4],
        }));
        const calls = Array.from({ length: 9 }, (_, i) => ({
            createdAt: new Date(NOW - i * 26 * 3_600_000).toISOString(),
            callStatus: 'completed',
        }));
        const s = summarizeTeacherActivity({ content, calls, rangeDays: 30, nowMs: NOW });
        const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
        expect(sum(Object.values(s.resources.byGroup))).toBe(s.resources.total);
        expect(sum(s.trend.daily.map((p) => p.count))).toBe(s.resources.total);
        expect(sum(s.trend.weekly.map((p) => p.count))).toBe(s.resources.total);
        expect(sum(s.heatmap.flat())).toBe(s.resources.total + s.calls.total);
        expect(s.heatmapMax).toBe(Math.max(...s.heatmap.flat()));
    });

    it('ignores future and unparseable timestamps', () => {
        const s = summarizeTeacherActivity({
            content: [{ createdAt: new Date(NOW + 3_600_000) }, { createdAt: new Date('nope') }],
            calls: [{ createdAt: 'garbage', callStatus: 'completed' }],
            rangeDays: 7,
            nowMs: NOW,
        });
        expect(s.resources.total).toBe(0);
        expect(s.calls.total).toBe(0);
        expect(s.activeDays).toBe(0);
    });
});

describe('helpers', () => {
    it('only accepts the offered ranges', () => {
        expect(parseRangeDays('7')).toBe(7);
        expect(parseRangeDays('90')).toBe(90);
        expect(parseRangeDays('365')).toBe(30);
        expect(parseRangeDays(null)).toBe(30);
    });

    it('groups tools for the donut', () => {
        expect(resourceGroupFor('micro-lesson')).toBe('lesson-plan');
        expect(resourceGroupFor('exam-paper')).toBe('assessment');
        expect(resourceGroupFor('virtual-field-trip')).toBe('teaching-aid');
        expect(resourceGroupFor('instant-answer')).toBe('other');
        expect(resourceGroupFor(undefined)).toBe('other');
    });
});
