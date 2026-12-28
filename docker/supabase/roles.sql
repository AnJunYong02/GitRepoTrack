-- The official Supabase Postgres image supplies these roles and the Auth schema.
\getenv database_password POSTGRES_PASSWORD
ALTER ROLE authenticator WITH PASSWORD :'database_password';
ALTER ROLE supabase_auth_admin WITH PASSWORD :'database_password';
