import { describe, expect, it } from "vitest";
import {
  buildDispatchRequest,
  RETRAIN_EVENT_TYPE,
  shouldTriggerRetrain,
  type DriftSignal,
} from "./retrain-policy";

const now = new Date("2026-12-01T12:00:00Z");
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000);
const drift: DriftSignal[] = [{ item_id: "a", item_name: "Syringes", drift_pct: 42 }];

describe("shouldTriggerRetrain", () => {
  it("does nothing when no item drifted", () => {
    expect(shouldTriggerRetrain([], null, now).trigger).toBe(false);
  });

  it("triggers on drift when no retrain has ever run", () => {
    expect(shouldTriggerRetrain(drift, null, now).trigger).toBe(true);
  });

  it("respects the cooldown window", () => {
    const d = shouldTriggerRetrain(drift, hoursAgo(3), now);
    expect(d.trigger).toBe(false);
    expect(d.reason).toMatch(/cooldown/);
  });

  it("triggers again once the cooldown has elapsed", () => {
    expect(shouldTriggerRetrain(drift, hoursAgo(25), now).trigger).toBe(true);
  });

  it("requires the configured minimum number of drifted items", () => {
    const policy = { cooldownHours: 24, minDriftedItems: 3 };
    expect(shouldTriggerRetrain(drift, null, now, policy).trigger).toBe(false);
  });
});

describe("buildDispatchRequest", () => {
  it("targets the repository_dispatch endpoint with the drift event", () => {
    const { url, init } = buildDispatchRequest("owner/repo", "tok", "hosp-1", drift);
    expect(url).toBe("https://api.github.com/repos/owner/repo/dispatches");
    expect(init.method).toBe("POST");
    const body = JSON.parse(init.body as string);
    expect(body.event_type).toBe(RETRAIN_EVENT_TYPE);
    expect(body.client_payload).toMatchObject({ hospital_id: "hosp-1", drifted_items: 1, max_drift_pct: 42 });
    expect(Object.keys(body.client_payload).length).toBeLessThanOrEqual(10);
  });

  it("rejects a malformed repository name", () => {
    expect(() => buildDispatchRequest("not a repo", "tok", "h", drift)).toThrow(/Invalid GitHub repository/);
  });
});
