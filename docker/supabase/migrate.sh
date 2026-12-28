#!/bin/sh
set -eu
umask 077
plan=$(mktemp)
trap 'rm -f "$plan"' EXIT HUP INT TERM

cat > "$plan" <<'SQL'
\set ON_ERROR_STOP on
BEGIN;
SELECT pg_advisory_xact_lock(673841902);
CREATE SCHEMA IF NOT EXISTS repotrack_deploy;
CREATE TABLE IF NOT EXISTS repotrack_deploy.schema_migrations (
  version text PRIMARY KEY,
  checksum text NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT now()
);
SQL

for migration in /migrations/*.sql; do
  [ -f "$migration" ] || continue
  version=$(basename "$migration")
  # Filenames and checksums below are embedded in SQL, so constrain the allowed filename characters.
  case "$version" in *[!A-Za-z0-9_.-]*) echo 'Invalid migration filename' >&2; exit 1 ;; esac
  checksum=$(sha256sum "$migration" | cut -d ' ' -f 1)
  cat >> "$plan" <<SQL
DO \$\$ BEGIN
  IF EXISTS (SELECT 1 FROM repotrack_deploy.schema_migrations WHERE version = '$version' AND checksum <> '$checksum') THEN
    RAISE EXCEPTION 'Applied migration was modified: $version';
  END IF;
END \$\$;
SELECT NOT EXISTS (SELECT 1 FROM repotrack_deploy.schema_migrations WHERE version = '$version') AS should_apply \gset
\if :should_apply
\echo Applying $version
\i $migration
INSERT INTO repotrack_deploy.schema_migrations(version, checksum) VALUES ('$version', '$checksum');
\endif
SQL
done

cat >> "$plan" <<'SQL'
-- Preserve RLS and the server-only access of roster/creation plans. No default grants on future tables.
REVOKE CREATE ON SCHEMA public FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.profiles, public.assignments, public.criteria_versions, public.roster,
  public.student_repos, public.push_events, public.snapshots, public.evaluations,
  public.commits, public.repo_status
TO authenticated;
REVOKE ALL ON public.org_students, public.assignment_creation_plans FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.is_staff(), public.get_leaderboard(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_staff(), public.get_leaderboard(uuid) TO authenticated, service_role;
COMMIT;
NOTIFY pgrst, 'reload schema';
SQL
psql -X -v ON_ERROR_STOP=1 -f "$plan"
