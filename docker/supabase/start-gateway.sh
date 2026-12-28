#!/bin/sh
set -eu
umask 077

# JWTs only contain these characters; rejecting anything else also makes sed substitution safe.
for key in "${SUPABASE_ANON_KEY:?}" "${SUPABASE_SERVICE_ROLE_KEY:?}"; do
  case "$key" in
    *[!A-Za-z0-9_.-]*) echo 'Invalid Supabase JWT API key' >&2; exit 1 ;;
  esac
done
sed -e "s|__ANON_KEY__|$SUPABASE_ANON_KEY|g" \
    -e "s|__SERVICE_ROLE_KEY__|$SUPABASE_SERVICE_ROLE_KEY|g" \
    /config/kong.template.yml > /tmp/kong.yml
exec /entrypoint.sh kong docker-start
