/**
 * "Your activity" panel on the Impact Dashboard.
 *
 * Four cards, modelled on a learner-analytics layout:
 *   1. Resources created  — total for the period + donut by tool
 *   2. Activity trend     — area chart, Daily / Weekly, change vs last period
 *   3. Parents reached    — parent calls by outcome (reconciled status)
 *   4. When you work      — day × hour heatmap in IST
 *
 * Every number is a count of stored records; nothing here is estimated.
 * Colours come from design tokens only (docs/DESIGN_TOKENS.md).
 */

'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, XAxis, YAxis } from 'recharts';
import { AlertCircle, CalendarDays, PhoneCall, RefreshCw } from 'lucide-react';
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/context/language-context';
import { cn } from '@/lib/utils';
import type { TeacherActivitySummary } from '@/lib/analytics/teacher-activity';

type Range = 7 | 30 | 90;
type Grain = 'daily' | 'weekly';

const CARD = 'min-w-0 bg-card border border-border shadow-soft rounded-surface-lg p-6';

function Segmented<T extends string | number>({
    value, options, onChange, label,
}: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
    return (
        <div role="radiogroup" aria-label={label} className="inline-flex items-center rounded-lg border border-border bg-muted/60 p-0.5">
            {options.map((o) => (
                <button
                    key={String(o.value)}
                    role="radio"
                    aria-checked={o.value === value}
                    onClick={() => onChange(o.value)}
                    className={cn(
                        'px-3 py-1 text-xs font-semibold rounded-md transition-colors',
                        o.value === value
                            ? 'bg-card text-foreground shadow-soft'
                            : 'text-muted-foreground hover:text-foreground',
                    )}
                >
                    {o.label}
                </button>
            ))}
        </div>
    );
}

interface Slice { key: string; label: string; value: number; color: string }

function Donut({ slices, total, centerLabel }: { slices: Slice[]; total: number; centerLabel: string }) {
    const config = Object.fromEntries(slices.map((s) => [s.key, { label: s.label, color: s.color }])) as ChartConfig;
    const data = total > 0 ? slices.filter((s) => s.value > 0) : [{ key: 'empty', label: '', value: 1, color: 'hsl(var(--muted))' }];
    return (
        <div className="flex flex-col gap-4">
            <div className="relative mx-auto h-[150px] w-[150px]">
                <ChartContainer config={config} className="aspect-square h-full w-full">
                    <PieChart>
                        {total > 0 && <ChartTooltip cursor={false} content={<ChartTooltipContent hideLabel nameKey="key" />} />}
                        <Pie data={data} dataKey="value" nameKey="key" innerRadius={52} outerRadius={70} strokeWidth={3} paddingAngle={total > 0 ? 2 : 0}>
                            {data.map((s) => <Cell key={s.key} fill={s.color} />)}
                        </Pie>
                    </PieChart>
                </ChartContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-2xl font-bold font-headline text-foreground">{total.toLocaleString('en-IN')}</span>
                    <span className="text-xs text-muted-foreground">{centerLabel}</span>
                </div>
            </div>
            <ul className="space-y-2">
                {slices.map((s) => (
                    <li key={s.key} className="flex items-center justify-between text-sm">
                        <span className="flex items-center gap-2 text-foreground">
                            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: s.color }} />
                            {s.label}
                        </span>
                        <span className="tabular-nums text-muted-foreground">
                            {s.value}
                            <span className="ml-2 inline-block w-10 text-right font-semibold text-foreground">
                                {total > 0 ? `${Math.round((s.value / total) * 100)}%` : '—'}
                            </span>
                        </span>
                    </li>
                ))}
            </ul>
        </div>
    );
}

function formatDay(iso: string): string {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

const HOUR_TICKS = [0, 3, 6, 9, 12, 15, 18, 21];
function hourLabel(h: number): string {
    if (h === 0) return '12am';
    if (h === 12) return '12pm';
    return h < 12 ? `${h}am` : `${h - 12}pm`;
}

export function TeacherActivityPanel({ userId }: { userId: string }) {
    const { t } = useLanguage();
    const [range, setRange] = useState<Range>(30);
    const [grain, setGrain] = useState<Grain>('daily');
    const [data, setData] = useState<TeacherActivitySummary | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);

    const load = useCallback(async () => {
        if (!userId) return;
        setLoading(true);
        setError(false);
        try {
            const res = await fetch(`/api/analytics/teacher-activity/${userId}?days=${range}`, { cache: 'no-store' });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            setData((await res.json()) as TeacherActivitySummary);
        } catch {
            setError(true);
        } finally {
            setLoading(false);
        }
    }, [userId, range]);

    useEffect(() => { load(); }, [load]);

    const dayNames = useMemo(
        () => [t('Mon'), t('Tue'), t('Wed'), t('Thu'), t('Fri'), t('Sat'), t('Sun')],
        [t],
    );

    const header = (
        <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
                <h2 className="text-xl font-bold font-headline text-foreground">{t('Your activity')}</h2>
                <p className="text-sm text-muted-foreground">
                    {t('What you created, when you worked and the parents you reached.')}
                </p>
            </div>
            <div className="flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-muted-foreground" aria-hidden />
                <Segmented<Range>
                    label={t('Time period')}
                    value={range}
                    onChange={setRange}
                    options={[
                        { value: 7, label: t('7 days') },
                        { value: 30, label: t('30 days') },
                        { value: 90, label: t('90 days') },
                    ]}
                />
            </div>
        </div>
    );

    if (loading && !data) {
        return (
            <section className="space-y-4">
                {header}
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                    <Skeleton className="h-[330px] rounded-surface-lg" />
                    <Skeleton className="h-[330px] rounded-surface-lg lg:col-span-2" />
                    <Skeleton className="h-[330px] rounded-surface-lg" />
                    <Skeleton className="h-[330px] rounded-surface-lg lg:col-span-2" />
                </div>
            </section>
        );
    }

    if (error && !data) {
        return (
            <section className="space-y-4">
                {header}
                <div className={cn(CARD, 'flex flex-wrap items-center justify-between gap-3')}>
                    <span className="flex items-center gap-2 text-sm text-foreground">
                        <AlertCircle className="h-4 w-4 text-destructive" />
                        {t("Couldn't load your activity.")}
                    </span>
                    <Button size="sm" variant="outline" onClick={load}>
                        <RefreshCw className="mr-2 h-3.5 w-3.5" />
                        {t('Retry')}
                    </Button>
                </div>
            </section>
        );
    }

    if (!data) return null;

    const resourceSlices: Slice[] = [
        { key: 'lesson-plan', label: t('Lesson plans'), value: data.resources.byGroup['lesson-plan'], color: 'hsl(var(--chart-1))' },
        { key: 'assessment', label: t('Quizzes & assessments'), value: data.resources.byGroup.assessment, color: 'hsl(var(--chart-3))' },
        { key: 'teaching-aid', label: t('Teaching aids'), value: data.resources.byGroup['teaching-aid'], color: 'hsl(var(--chart-2))' },
        { key: 'other', label: t('Other tools'), value: data.resources.byGroup.other, color: 'hsl(var(--chart-4))' },
    ];
    const callSlices: Slice[] = [
        { key: 'connected', label: t('Connected'), value: data.calls.connected, color: 'hsl(var(--success))' },
        { key: 'notReached', label: t('Not reached'), value: data.calls.notReached, color: 'hsl(var(--chart-4))' },
        { key: 'inProgress', label: t('In progress'), value: data.calls.inProgress, color: 'hsl(var(--info))' },
        ...(data.calls.whatsapp > 0
            ? [{ key: 'whatsapp', label: t('Sent on WhatsApp'), value: data.calls.whatsapp, color: 'hsl(var(--muted-foreground))' }]
            : []),
    ];

    const series = grain === 'daily' ? data.trend.daily : data.trend.weekly;
    const trendConfig = { count: { label: t('Resources created'), color: 'hsl(var(--primary))' } } satisfies ChartConfig;
    const change = data.resources.changePct;

    return (
        <section className={cn('space-y-4 transition-opacity', loading && 'opacity-60')} aria-busy={loading}>
            {header}

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                {/* 1. Resources created */}
                <div className={CARD}>
                    <p className="text-sm font-medium text-muted-foreground">{t('Resources created')}</p>
                    <p className="mb-4 text-xs text-muted-foreground">{t('By tool, in this period')}</p>
                    <Donut slices={resourceSlices} total={data.resources.total} centerLabel={t('resources')} />
                </div>

                {/* 2. Activity trend */}
                <div className={cn(CARD, 'lg:col-span-2 flex flex-col')}>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                            <p className="text-sm font-medium text-muted-foreground">{t('Activity trend')}</p>
                            <div className="mt-1 flex items-baseline gap-2">
                                <span className="text-3xl font-bold font-headline text-foreground tabular-nums">
                                    {data.resources.total.toLocaleString('en-IN')}
                                </span>
                                {change !== null && (
                                    <span
                                        className={cn(
                                            'rounded-full px-2 py-0.5 text-xs font-semibold',
                                            change >= 0 ? 'bg-success/10 text-success' : 'bg-warning/10 text-warning',
                                        )}
                                    >
                                        {change >= 0 ? '+' : ''}{change}%
                                    </span>
                                )}
                                <span className="text-xs text-muted-foreground">
                                    {change !== null ? t('vs previous period') : t('resources created')}
                                </span>
                            </div>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                                {data.activeDays} {t('active days')} · {formatDay(data.from)} – {formatDay(data.to)}
                            </p>
                        </div>
                        <Segmented<Grain>
                            label={t('Group by')}
                            value={grain}
                            onChange={setGrain}
                            options={[
                                { value: 'daily', label: t('Daily') },
                                { value: 'weekly', label: t('Weekly') },
                            ]}
                        />
                    </div>
                    <ChartContainer config={trendConfig} className="mt-4 aspect-auto h-[220px] w-full">
                        <AreaChart data={series} margin={{ left: -16, right: 8, top: 8 }}>
                            <defs>
                                <linearGradient id="activityFill" x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="0%" stopColor="var(--color-count)" stopOpacity={0.28} />
                                    <stop offset="100%" stopColor="var(--color-count)" stopOpacity={0.02} />
                                </linearGradient>
                            </defs>
                            <CartesianGrid vertical={false} strokeDasharray="3 3" />
                            <XAxis
                                dataKey="date"
                                tickLine={false}
                                axisLine={false}
                                tickMargin={8}
                                minTickGap={28}
                                tickFormatter={formatDay}
                            />
                            <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={40} />
                            <ChartTooltip
                                cursor={{ strokeDasharray: '4 4' }}
                                content={
                                    <ChartTooltipContent
                                        labelFormatter={(v) =>
                                            grain === 'weekly' ? `${t('Week of')} ${formatDay(String(v))}` : formatDay(String(v))
                                        }
                                    />
                                }
                            />
                            <Area
                                type="monotone"
                                dataKey="count"
                                stroke="var(--color-count)"
                                strokeWidth={2.25}
                                fill="url(#activityFill)"
                                activeDot={{ r: 4 }}
                            />
                        </AreaChart>
                    </ChartContainer>
                </div>

                {/* 3. Parents reached */}
                <div className={CARD}>
                    <p className="text-sm font-medium text-muted-foreground">{t('Parents reached')}</p>
                    <p className="mb-4 text-xs text-muted-foreground">{t('Parent calls by outcome, in this period')}</p>
                    {data.calls.total > 0 ? (
                        <Donut slices={callSlices} total={data.calls.total} centerLabel={t('calls')} />
                    ) : (
                        <div className="flex h-[250px] flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border bg-muted/40 p-4 text-center">
                            <PhoneCall className="h-6 w-6 text-primary" aria-hidden />
                            <p className="text-sm text-foreground">{t('No parent calls in this period yet.')}</p>
                            <Button asChild size="sm" variant="outline">
                                <Link href="/attendance">{t('Go to attendance')}</Link>
                            </Button>
                        </div>
                    )}
                </div>

                {/* 4. Heatmap */}
                <div className={cn(CARD, 'lg:col-span-2')}>
                    <p className="text-sm font-medium text-muted-foreground">{t('When you work (IST)')}</p>
                    <p className="mb-4 text-xs text-muted-foreground">
                        {t('Resources created and parent calls, by day and hour')}
                    </p>
                    <div className="overflow-x-auto">
                        <div className="min-w-[560px]">
                            <div className="grid gap-[3px]" style={{ gridTemplateColumns: '40px repeat(24, minmax(0, 1fr))' }}>
                                {data.heatmap.map((row, day) => (
                                    <div key={day} className="contents">
                                        <span className="pr-2 text-xs leading-[18px] text-muted-foreground">{dayNames[day]}</span>
                                        {row.map((v, hour) => {
                                            const level = data.heatmapMax > 0 ? v / data.heatmapMax : 0;
                                            return (
                                                <span
                                                    key={hour}
                                                    title={`${dayNames[day]} ${hourLabel(hour)} · ${v}`}
                                                    className="h-[18px] rounded-surface-sm"
                                                    style={{
                                                        backgroundColor: v > 0
                                                            ? `hsl(var(--chart-3) / ${(0.18 + 0.82 * level).toFixed(2)})`
                                                            : 'hsl(var(--muted))',
                                                    }}
                                                />
                                            );
                                        })}
                                    </div>
                                ))}
                                <span />
                                {Array.from({ length: 24 }, (_, h) => (
                                    <span key={h} className="pt-1 text-xs text-muted-foreground">
                                        {HOUR_TICKS.includes(h) ? hourLabel(h) : ''}
                                    </span>
                                ))}
                            </div>
                            <div className="mt-3 flex items-center justify-end gap-2 text-xs text-muted-foreground">
                                <span>{t('Less')}</span>
                                {[0, 0.25, 0.5, 0.75, 1].map((l) => (
                                    <span
                                        key={l}
                                        className="h-3 w-3 rounded-surface-sm"
                                        style={{
                                            backgroundColor: l === 0 ? 'hsl(var(--muted))' : `hsl(var(--chart-3) / ${(0.18 + 0.82 * l).toFixed(2)})`,
                                        }}
                                    />
                                ))}
                                <span>{t('More')}</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
}
