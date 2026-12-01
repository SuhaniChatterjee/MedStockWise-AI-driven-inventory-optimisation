"""
Static checks on the Row-Level Security policy set.

Replays every migration in order (CREATE POLICY adds, DROP POLICY / DROP TABLE
removes) to compute the policy set the database ends up with, then asserts the
multi-tenant invariants. Runs in CI without a database, so a migration that
weakens tenant isolation fails the build before it can be deployed.

Run: python3 -m pytest supabase/tests -v
"""
import re
from pathlib import Path

import pytest

MIGRATIONS = Path(__file__).resolve().parents[1] / "migrations"

# Bump this deliberately when a migration intentionally adds/removes policies.
EXPECTED_POLICY_COUNT = 43

# Every table that carries hospital_id (one tenant = one hospital).
TENANT_TABLES = {
    "profiles",
    "inventory_items",
    "predictions",
    "prediction_history",
    "alerts_history",
    "alert_configurations",
    "cost_optimization",
    "usage_observations",
    "activity_logs",
    "demand_baselines",
}

POLICY_RE = re.compile(
    r'(create|drop)\s+policy\s+(?:if\s+exists\s+)?(?:"([^"]+)"|(\w+))\s+on\s+(?:public\.)?"?(\w+)"?([^;]*);',
    re.IGNORECASE | re.DOTALL,
)
CREATE_TABLE_RE = re.compile(r"create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?(\w+)", re.I)
RLS_ENABLED_RE = re.compile(r"alter\s+table\s+(?:public\.)?(\w+)\s+enable\s+row\s+level\s+security", re.I)


def _strip_comments(sql: str) -> str:
    return re.sub(r"--[^\n]*", "", sql)


def replay():
    policies: dict[tuple[str, str], str] = {}
    tables: set[str] = set()
    rls_enabled: set[str] = set()
    for path in sorted(MIGRATIONS.glob("*.sql")):
        sql = _strip_comments(path.read_text())
        tables.update(t.lower() for t in CREATE_TABLE_RE.findall(sql))
        rls_enabled.update(t.lower() for t in RLS_ENABLED_RE.findall(sql))
        for m in POLICY_RE.finditer(sql):
            action, quoted, bare, table, body = m.groups()
            key = (table.lower(), quoted or bare)
            if action.lower() == "create":
                policies[key] = " ".join(body.split()).lower()
            else:
                policies.pop(key, None)
    return policies, tables, rls_enabled


@pytest.fixture(scope="module")
def state():
    return replay()


def test_expected_policy_count(state):
    policies, _, _ = state
    assert len(policies) == EXPECTED_POLICY_COUNT, (
        f"Net RLS policy count is {len(policies)}, expected {EXPECTED_POLICY_COUNT}. "
        "If this change is intentional, update EXPECTED_POLICY_COUNT."
    )


def test_rls_enabled_on_every_table(state):
    _, tables, rls_enabled = state
    missing = tables - rls_enabled
    assert not missing, f"Tables without RLS enabled: {sorted(missing)}"


@pytest.mark.parametrize("table", sorted(TENANT_TABLES))
def test_every_tenant_table_has_restrictive_guard(state, table):
    policies, _, _ = state
    guard = policies.get((table, "Tenant isolation guard"))
    assert guard is not None, f"{table} has no restrictive tenant guard"
    assert "as restrictive" in guard
    assert "hospital_id = public.current_hospital_id()" in guard
    assert "with check" in guard, f"{table} guard must also constrain writes"


def test_tenant_tables_never_open_to_everyone(state):
    """No authenticated policy on a tenant table may be USING (true)."""
    policies, _, _ = state
    offenders = [
        (t, n) for (t, n), body in policies.items()
        if t in TENANT_TABLES and "to service_role" not in body and "using (true)" in body
    ]
    assert not offenders, f"Tenant tables readable by everyone: {offenders}"


def test_global_model_registry_is_read_only_for_users(state):
    policies, _, _ = state
    writes = [
        n for (t, n), body in policies.items()
        if t == "model_registry" and "for select" not in body and "to service_role" not in body
    ]
    assert not writes, f"Non-service-role write policies on model_registry: {writes}"


def test_password_history_is_service_role_only(state):
    policies, _, _ = state
    user_facing = [
        n for (t, n), body in policies.items()
        if t == "password_history" and "to service_role" not in body
    ]
    assert not user_facing, f"password_history exposed to users via: {user_facing}"
