/**
 * API Route: GET /api/analytics/teacher-activity/[userId]?days=7|30|90
 *
 * Powers the "Your activity" panel on the Impact Dashboard: resources created
 * (vs the previous period, split by tool), a daily / weekly trend, parent calls
 * by outcome and an IST day × hour heatmap. Counts only, nothing estimated;
 * the shaping lives in `summarizeTeacherActivity` so it is unit-tested.
 *
 * Auth: signed in, and the caller must be the teacher OR an admin (same rule
 * as /api/analytics/teacher-health).
 */

import { NextRequest, NextResponse } from 'next/server';
import { Timestamp } from 'firebase-admin/firestore';
import { getDb } from '@/lib/firebase-admin';
import { logger } from '@/lib/logger';
import { isAdmin } from '@/lib/auth-utils';
import {
    parseRangeDays,
    rangeStartMs,
    summarizeTeacherActivity,
    type CallRow,
    type ContentRow,
} from '@/lib/analytics/teacher-activity';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DAY_MS = 86_400_000;
/** Hard caps so one very active account can never make this route slow. */
const MAX_CONTENT_ROWS = 2000;
const MAX_CALL_ROWS = 1000;

function toDate(v: unknown): Date | null {
    if (!v) return null;
    const maybe = v as { toDate?: () => Date };
    if (typeof maybe.toDate === 'function') return maybe.toDate();
    if (typeof v === 'string' || typeof v === 'number') {
        const d = new Date(v);
        return Number.isFinite(d.getTime()) ? d : null;
    }
    return null;
}

export async function GET(
    req: NextRequest,
    { params }: { params: Promise<{ userId: string }> },
) {
    const callerUid = req.headers.get('x-user-id');
    if (!callerUid) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const { userId } = await params;
    if (!userId) {
        return NextResponse.json({ error: 'userId required' }, { status: 400 });
    }
    if (callerUid !== userId && !(await isAdmin(callerUid))) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const rangeDays = parseRangeDays(req.nextUrl.searchParams.get('days'));
    const nowMs = Date.now();
    const start = rangeStartMs(rangeDays, nowMs);
    // Read one extra period back so the panel can show the change vs last period.
    const contentSince = start - rangeDays * DAY_MS;

    try {
        const db = await getDb();
        const [contentSnap, callSnap] = await Promise.all([
            db.collection('users').doc(userId).collection('content')
                .where('createdAt', '>=', Timestamp.fromMillis(contentSince))
                .orderBy('createdAt', 'desc')
                .limit(MAX_CONTENT_ROWS)
                .get(),
            // parent_outreach.createdAt is an ISO-8601 UTC string, so a string range is a time range.
            // Uses the existing (teacherUid, createdAt desc) composite index.
            db.collection('parent_outreach')
                .where('teacherUid', '==', userId)
                .where('createdAt', '>=', new Date(start).toISOString())
                .orderBy('createdAt', 'desc')
                .limit(MAX_CALL_ROWS)
                .get(),
        ]);

        const content: ContentRow[] = [];
        for (const doc of contentSnap.docs) {
            const data = doc.data() ?? {};
            if (data.deletedAt) continue; // soft-deleted
            const createdAt = toDate(data.createdAt);
            if (createdAt) content.push({ createdAt, type: data.type });
        }

        const calls: CallRow[] = callSnap.docs.map((doc) => {
            const d = doc.data() ?? {};
            return {
                createdAt: d.createdAt,
                updatedAt: d.updatedAt,
                callStatus: d.callStatus,
                engineFailure: d.engineFailure,
            };
        });

        return NextResponse.json(summarizeTeacherActivity({ content, calls, rangeDays, nowMs }));
    } catch (error) {
        logger.error('Failed to build teacher activity summary', error, 'ANALYTICS', { userId });
        return NextResponse.json({ error: 'temporary' }, { status: 503 });
    }
}
