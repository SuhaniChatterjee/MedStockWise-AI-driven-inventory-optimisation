// Pure decision logic for drift-triggered retraining. No Deno/Supabase
// imports, so it is unit-tested by Vitest in CI (retrain-policy.test.ts).
//
// Flow: run-predictions -> monitoring raises data_drift alerts ->
// maybeTriggerRetrain (retrain.ts) asks shouldTriggerRetrain() -> if yes,
// fires a GitHub repository_dispatch ("drift-detected") that starts
// .github/workflows/retrain.yml (retrain -> test -> commit -> redeploy).

export const RETRAIN_EVENT_TYPE = "drift-detected";

export interface DriftSignal {
  item_id: string;
  item_name?: string;
  drift_pct: number;
}

export interface RetrainPolicy {
  /** Minimum gap between two triggered retrains, across all hospitals. */
  cooldownHours: number;
  /** How many items must have drifted in one run before we retrain. */
  minDriftedItems: number;
}

export const DEFAULT_RETRAIN_POLICY: RetrainPolicy = {
  cooldownHours: 24,
  minDriftedItems: 1,
};

export interface RetrainDecision {
  trigger: boolean;
  reason: string;
}

export function shouldTriggerRetrain(
  drift: DriftSignal[],
  lastTriggeredAt: Date | null,
  now: Date,
  policy: RetrainPolicy = DEFAULT_RETRAIN_POLICY
): RetrainDecision {
  if (drift.length === 0) {
    return { trigger: false, reason: "no drift detected" };
  }
  if (drift.length < policy.minDriftedItems) {
    return {
      trigger: false,
      reason: `${drift.length} drifted item(s), below threshold of ${policy.minDriftedItems}`,
    };
  }
  if (lastTriggeredAt) {
    const hoursSince = (now.getTime() - lastTriggeredAt.getTime()) / 3_600_000;
    if (hoursSince < policy.cooldownHours) {
      return {
        trigger: false,
        reason: `cooldown: last retrain triggered ${hoursSince.toFixed(1)}h ago (< ${policy.cooldownHours}h)`,
      };
    }
  }
  return { trigger: true, reason: `${drift.length} item(s) drifted beyond threshold` };
}

export function buildDispatchRequest(
  repository: string,
  token: string,
  hospitalId: string,
  drift: DriftSignal[]
): { url: string; init: RequestInit } {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository)) {
    throw new Error(`Invalid GitHub repository "${repository}" (expected owner/name)`);
  }
  // client_payload is capped at 10 top-level keys by GitHub; keep it small.
  const maxDrift = Math.max(...drift.map((d) => d.drift_pct));
  return {
    url: `https://api.github.com/repos/${repository}/dispatches`,
    init: {
      method: "POST",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        event_type: RETRAIN_EVENT_TYPE,
        client_payload: {
          hospital_id: hospitalId,
          drifted_items: drift.length,
          max_drift_pct: maxDrift,
          items: drift.slice(0, 20).map((d) => d.item_name ?? d.item_id),
        },
      }),
    },
  };
}
