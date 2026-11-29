/**
 * GET /api/analytics/teacher-activity/[userId] — auth and data-shape contract.
 * A teacher may only read their own activity (admins excepted), and
 * soft-deleted resources never count.
 */

const mockIsAdmin = jest.fn();
const mockJson = jest.fn();

jest.mock('next/server', () => ({
    NextResponse: { json: (body: unknown, init?: { status?: number }) => { mockJson(body, init); return { status: init?.status ?? 200, body }; } },
}));
jest.mock('@/lib/logger', () => ({ logger: { error: jest.fn(), info: jest.fn(), warn: jest.fn() } }));
jest.mock('@/lib/auth-utils', () => ({ isAdmin: (...a: unknown[]) => mockIsAdmin(...a) }));
jest.mock('firebase-admin/firestore', () => ({ Timestamp: { fromMillis: (ms: number) => ({ ms }) } }));

const now = Date.now();
const contentDocs = [
    { data: () => ({ createdAt: { toDate: () => new Date(now - 3_600_000) }, type: 'lesson-plan' }) },
    { data: () => ({ createdAt: { toDate: () => new Date(now - 3_600_000) }, type: 'quiz', deletedAt: { s: 1 } }) },
];
const callDocs = [
    { data: () => ({ createdAt: new Date(now - 3_600_000).toISOString(), callStatus: 'completed' }) },
];

function query(docs: unknown[]) {
    const q: Record<string, unknown> = {};
    q.where = () => q;
    q.orderBy = () => q;
    q.limit = () => q;
    q.get = async () => ({ docs });
    return q;
}

jest.mock('@/lib/firebase-admin', () => ({
    getDb: jest.fn().mockResolvedValue({
        collection: (name: string) =>
            name === 'users'
                ? { doc: () => ({ collection: () => query(contentDocs) }) }
                : query(callDocs),
    }),
}));

import { GET } from '@/app/api/analytics/teacher-activity/[userId]/route';

function req(caller: string | null, days = '7') {
    return {
        headers: { get: (k: string) => (k === 'x-user-id' ? caller : null) },
        nextUrl: { searchParams: new URLSearchParams({ days }) },
    } as never;
}
const params = (userId: string) => ({ params: Promise.resolve({ userId }) });

describe('teacher-activity route', () => {
    beforeEach(() => { jest.clearAllMocks(); mockIsAdmin.mockResolvedValue(false); });

    it('401 without a signed-in caller', async () => {
        const res = await GET(req(null), params('t1'));
        expect(res.status).toBe(401);
    });

    it("403 when reading another teacher's activity", async () => {
        const res = await GET(req('t2'), params('t1'));
        expect(res.status).toBe(403);
    });

    it('returns the summary for the owner and skips soft-deleted resources', async () => {
        const res = await GET(req('t1'), params('t1'));
        expect(res.status).toBe(200);
        const body = mockJson.mock.calls[0][0];
        expect(body.rangeDays).toBe(7);
        expect(body.resources.total).toBe(1);
        expect(body.calls.connected).toBe(1);
    });

    it('lets an admin read any teacher', async () => {
        mockIsAdmin.mockResolvedValue(true);
        const res = await GET(req('admin'), params('t1'));
        expect(res.status).toBe(200);
    });
});
