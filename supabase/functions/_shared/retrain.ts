import { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.74.0";
import { buildDispatchRequest, shouldTriggerRetrain, type DriftSignal } from "./retrain-policy.ts";
import type { MonitorAlert } from "./monitoring.ts";

// Secrets (supabase secrets set ...):
//   GITHUB_DISPATCH_TOKEN  fine-grained PAT scoped to this repo, Contents: read & write
//   GITHUB_REPOSITORY      "owner/repo" whose .github/workflows/retrain.yml to start
const GITHUB_DISPATCH_TOKEN = Deno.env.get("GITHUB_DISPATCH_TOKEN");
const GITHUB_REPOSITORY = Deno.env.get("GITHUB_REPOSITORY");

export interface RetrainOutcome {
  triggered: boolean;
  reason: string;
  alert?: MonitorAlert;
}

/**
 * Closes the drift -> retrain loop: when monitoring flags demand drift, start
 * the retraining workflow on GitHub Actions. Every trigger is recorded as a
 * `model_retrain` alert, which doubles as the cooldown record (one retrain
 * per 24h across all hospitals, since the model is global).
 *
 * Best-effort: a failed dispatch is logged and reported, never thrown -- it
 * must not fail the prediction run that detected the drift.
 */
export async function maybeTriggerRetrain(
  supabase: SupabaseClient,
  hospitalId: string,
  monitorAlerts: MonitorAlert[]
): Promise<RetrainOutcome> {
  const drift: DriftSignal[] = monitorAlerts
    .filter((a) => a.alert_type === "data_drift")
    .map((a) => ({
      item_id: a.item_id,
      item_name: a.title.replace(/^Demand Drift:\s*/, ""),
      drift_pct: Number(a.metadata.drift_pct ?? 0),
    }));

  if (drift.length === 0) {
    return { triggered: false, reason: "no drift detected" };
  }

  const { data: last } = await supabase
    .from("alerts_history")
    .select("created_at")
    .eq("alert_type", "model_retrain")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const decision = shouldTriggerRetrain(drift, last ? new Date(last.created_at) : null, new Date());
  if (!decision.trigger) {
    return { triggered: false, reason: decision.reason };
  }

  if (!GITHUB_DISPATCH_TOKEN || !GITHUB_REPOSITORY) {
    console.warn("Drift detected but GITHUB_DISPATCH_TOKEN/GITHUB_REPOSITORY not set -- retrain not triggered");
    return { triggered: false, reason: "retrain dispatch not configured" };
  }

  try {
    const { url, init } = buildDispatchRequest(GITHUB_REPOSITORY, GITHUB_DISPATCH_TOKEN, hospitalId, drift);
    const res = await fetch(url, init);
    if (res.status !== 204) {
      const body = await res.text();
      console.error(`Retrain dispatch failed: ${res.status} ${body.slice(0, 200)}`);
      return { triggered: false, reason: `GitHub dispatch returned ${res.status}` };
    }
  } catch (error) {
    console.error("Retrain dispatch error:", error instanceof Error ? error.message : error);
    return { triggered: false, reason: "GitHub dispatch request failed" };
  }

  const maxDrift = Math.max(...drift.map((d) => d.drift_pct));
  return {
    triggered: true,
    reason: decision.reason,
    alert: {
      alert_type: "model_retrain",
      severity: "info",
      title: "Model retraining started",
      message: `Demand drift on ${drift.length} item(s) (max ${maxDrift}%) triggered automatic retraining of the global demand model.`,
      item_id: drift[0].item_id,
      hospital_id: hospitalId,
      metadata: { drifted_items: drift.map((d) => d.item_name), max_drift_pct: maxDrift },
    },
  };
}
