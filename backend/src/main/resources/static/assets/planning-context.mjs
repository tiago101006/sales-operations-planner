import { monthRange } from './ui.mjs';

export function selectOverviewPlan(plans, requested, preferences = {}) {
  for (const id of [requested, preferences.favorito, preferences.ultimo]) {
    if (id == null) continue;
    const match = plans.find(p => String(p.id) === String(id));
    if (match) return match;
  }
  return plans[0];
}

export function planLabel(p) {
  const period = p.periodoInicio && p.periodoFim ? monthRange(p.periodoInicio, p.periodoFim) : 'Revisão #' + p.revisaoId;
  return `Plano #${p.id} · ${period}`;
}

// A direct link must never silently open a different plan for editing.
export async function workingPlan(ctx, plans, explicit) {
  if (!plans.length) return;
  let plan;
  if (explicit) {
    plan = plans.find(p => String(p.id) === String(explicit));
    if (!plan) throw new Error('O plano indicado não está disponível. Escolhe outro plano em Planos publicados.');
  } else {
    const active = ctx.state?.activePlan;
    plan = plans.find(p => String(p.id) === String(active));
    if (!plan) {
      const prefs = await ctx.api.get('/planos/preferencias').catch(() => ({}));
      plan = selectOverviewPlan(plans, null, prefs);
      if (active) ctx.planUnavailable?.(plan);
    }
  }
  ctx.usePlan?.(plan.id);
  return plan;
}
