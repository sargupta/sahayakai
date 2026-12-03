/**
 * Plan type utilities — backward-compatible normalization during migration.
 *
 * New tiers: 'free' | 'pro' | 'gold' | 'premium'
 * Legacy mapping: old 'pro' → 'gold', old 'institution' → 'premium'
 *
 * Remove legacy aliases once Firestore migration is confirmed complete.
 */

export type PlanType = 'free' | 'pro' | 'gold' | 'premium';

const LEGACY_MAP: Record<string, PlanType> = {
    institution: 'premium',
    // 'pro' stays 'pro' — it's a valid new tier
};

/** Normalize any planType value (including legacy) to the current enum. */
export function normalizePlan(raw: string | undefined | null): PlanType {
    if (!raw) return 'free';
    const lower = raw.trim().toLowerCase();
    return LEGACY_MAP[lower] ?? (isValidPlan(lower) ? lower : 'free');
}

const PLAN_RANK: Record<PlanType, number> = { free: 0, pro: 1, gold: 2, premium: 3 };

/**
 * Lift a plan to the deployment's plan floor (`PLAN_FLOOR`), never lower it.
 *
 * During the school pilot every teacher who signs in is treated as at least
 * Pro (founder decision, 3 Dec 2026): cloud voice for VIDYA (Sarvam / neural
 * TTS) and Pro usage limits, without anyone paying. A paid Gold or Premium
 * user keeps their tier. An unset, empty or unknown floor changes nothing, so
 * removing `PLAN_FLOOR` from the service returns everyone to their own plan.
 */
export function applyPlanFloor(plan: PlanType, floorRaw: string | undefined | null): PlanType {
    if (!floorRaw) return plan;
    const floor = floorRaw.trim().toLowerCase();
    if (!isValidPlan(floor)) return plan;
    return PLAN_RANK[floor] > PLAN_RANK[plan] ? floor : plan;
}

function isValidPlan(v: string): v is PlanType {
    return v === 'free' || v === 'pro' || v === 'gold' || v === 'premium';
}

/** Returns true if the user has any paid plan (pro, gold, or premium). */
export function hasPaidPlan(planType: string | undefined | null): boolean {
    const plan = normalizePlan(planType);
    return plan !== 'free';
}

/** Returns true if the user has gold or premium tier (the old "pro or institution" check). */
export function hasAdvancedPlan(planType: string | undefined | null): boolean {
    const plan = normalizePlan(planType);
    return plan === 'gold' || plan === 'premium';
}
