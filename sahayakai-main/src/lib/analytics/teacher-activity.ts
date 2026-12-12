/**
 * Teacher activity summary for the Impact Dashboard's "Your activity" panel.
 *
 * Pure function: takes the raw rows the API route read from Firestore and
 * returns everything the panel draws: resources created (with the change vs
 * the previous period and a split by tool), a daily / weekly trend, parent
 * calls by outcome, and a day-of-week × hour heatmap.
 *
 * Every number here is a COUNT of stored records. Nothing is estimated.
 *
 * Time zone: buckets are built in India Standard Time (UTC+05:30, no DST), so
 * a lesson plan made at 9 pm in Bengaluru lands on that evening, not on the
 * next UTC day.
 *
 * Call outcomes are read through `reconcileCallStatus` (CLAUDE.md standing
 * law 1), never from the raw `callStatus` field.
 */

import { reconcileCallStatus } from '@/lib/attendance/reconcile-call-status';

export const ACTIVITY_TIME_ZONE = 'Asia/Kolkata';
const IST_OFFSET_MS = 330 * 60 * 1000;
const DAY_MS = 86_400_000;

export const ACTIVITY_RANGES = [7, 30, 90] as const;
export type ActivityRangeDays = typeof ACTIVITY_RANGES[number];

export function parseRangeDays(raw: string | null | undefined): ActivityRangeDays {
    const n = Number(raw);
    return (ACTIVITY_RANGES as readonly number[]).includes(n) ? (n as ActivityRangeDays) : 30;
}

/** Tool groups shown in the "Resources created" donut. */
export const RESOURCE_GROUPS = ['lesson-plan', 'assessment', 'teaching-aid', 'other'] as const;
export type ResourceGroup = typeof RESOURCE_GROUPS[number];

export function resourceGroupFor(type: unknown): ResourceGroup {
    switch (type) {
        case 'lesson-plan':
        case 'micro-lesson':
            return 'lesson-plan';
        case 'quiz':
        case 'exam-paper':
        case 'assessment':
        case 'rubric':
        case 'worksheet':
            return 'assessment';
        case 'visual-aid':
        case 'virtual-field-trip':
            return 'teaching-aid';
        default:
            return 'other';
    }
}

export interface ContentRow {
    createdAt: Date;
    type?: unknown;
}

export interface CallRow {
    createdAt?: unknown;
    updatedAt?: unknown;
    callStatus?: unknown;
    engineFailure?: unknown;
}

export interface TrendPoint {
    /** IST calendar date of the bucket start, YYYY-MM-DD. */
    date: string;
    count: number;
}

export interface TeacherActivitySummary {
    rangeDays: ActivityRangeDays;
    timeZone: typeof ACTIVITY_TIME_ZONE;
    /** IST calendar dates covered, inclusive. */
    from: string;
    to: string;
    resources: {
        total: number;
        previousTotal: number;
        /** Whole-percent change vs the previous period; null when the previous period had none. */
        changePct: number | null;
        byGroup: Record<ResourceGroup, number>;
    };
    trend: {
        daily: TrendPoint[];
        weekly: TrendPoint[];
    };
    calls: {
        total: number;
        connected: number;
        notReached: number;
        inProgress: number;
        whatsapp: number;
    };
    /** heatmap[day][hour], day 0 = Monday … 6 = Sunday, hour 0–23 IST. */
    heatmap: number[][];
    heatmapMax: number;
    /** Days in the range with at least one resource created or call placed. */
    activeDays: number;
}

/** Shift a UTC instant so its UTC fields read as IST wall-clock time. */
function toIst(ms: number): Date {
    return new Date(ms + IST_OFFSET_MS);
}

function istDateKey(ms: number): string {
    return toIst(ms).toISOString().slice(0, 10);
}

/** UTC ms of 00:00 IST on the IST calendar day containing `ms`. */
function istMidnight(ms: number): number {
    const d = toIst(ms);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - IST_OFFSET_MS;
}

/** Start of the current range (00:00 IST, `days` calendar days including today). */
export function rangeStartMs(days: number, nowMs: number): number {
    return istMidnight(nowMs) - (days - 1) * DAY_MS;
}

function parseCallTime(v: unknown): number | null {
    if (typeof v !== 'string') return null;
    const ms = Date.parse(v);
    return Number.isFinite(ms) ? ms : null;
}

export function summarizeTeacherActivity(input: {
    content: ContentRow[];
    calls: CallRow[];
    rangeDays: ActivityRangeDays;
    nowMs?: number;
}): TeacherActivitySummary {
    const nowMs = input.nowMs ?? Date.now();
    const days = input.rangeDays;
    const start = rangeStartMs(days, nowMs);
    const prevStart = start - days * DAY_MS;

    const daily: TrendPoint[] = [];
    const dailyIndex = new Map<string, number>();
    for (let i = 0; i < days; i++) {
        const key = istDateKey(start + i * DAY_MS);
        dailyIndex.set(key, i);
        daily.push({ date: key, count: 0 });
    }

    const heatmap: number[][] = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
    const active = new Set<string>();
    const byGroup: Record<ResourceGroup, number> = { 'lesson-plan': 0, assessment: 0, 'teaching-aid': 0, other: 0 };
    let total = 0;
    let previousTotal = 0;

    const mark = (ms: number) => {
        const ist = toIst(ms);
        const day = (ist.getUTCDay() + 6) % 7; // Monday = 0
        heatmap[day][ist.getUTCHours()] += 1;
        active.add(istDateKey(ms));
    };

    for (const row of input.content) {
        const ms = row.createdAt instanceof Date ? row.createdAt.getTime() : NaN;
        if (!Number.isFinite(ms) || ms > nowMs) continue;
        if (ms >= start) {
            total += 1;
            byGroup[resourceGroupFor(row.type)] += 1;
            const idx = dailyIndex.get(istDateKey(ms));
            if (idx !== undefined) daily[idx].count += 1;
            mark(ms);
        } else if (ms >= prevStart) {
            previousTotal += 1;
        }
    }

    const calls = { total: 0, connected: 0, notReached: 0, inProgress: 0, whatsapp: 0 };
    for (const row of input.calls) {
        const ms = parseCallTime(row.createdAt);
        if (ms === null || ms < start || ms > nowMs) continue;
        const status = reconcileCallStatus(row, nowMs);
        if (!status) continue;
        calls.total += 1;
        if (status === 'completed') calls.connected += 1;
        else if (status === 'manual') calls.whatsapp += 1;
        else if (status === 'initiated' || status === 'ringing' || status === 'in_progress') calls.inProgress += 1;
        else calls.notReached += 1;
        mark(ms);
    }

    // Weekly buckets: consecutive 7-day blocks ending today, oldest first.
    const weekly: TrendPoint[] = [];
    for (let end = daily.length; end > 0; end -= 7) {
        const from = Math.max(0, end - 7);
        let count = 0;
        for (let i = from; i < end; i++) count += daily[i].count;
        weekly.unshift({ date: daily[from].date, count });
    }

    const changePct = previousTotal > 0 ? Math.round(((total - previousTotal) / previousTotal) * 100) : null;
    let heatmapMax = 0;
    for (const row of heatmap) for (const v of row) if (v > heatmapMax) heatmapMax = v;

    return {
        rangeDays: days,
        timeZone: ACTIVITY_TIME_ZONE,
        from: daily[0].date,
        to: daily[daily.length - 1].date,
        resources: { total, previousTotal, changePct, byGroup },
        trend: { daily, weekly },
        calls,
        heatmap,
        heatmapMax,
        activeDays: [...active].filter((k) => dailyIndex.has(k)).length,
    };
}
