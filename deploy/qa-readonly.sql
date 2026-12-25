-- Read-only database user for testers (Adminer). Safe to run again: it only resets the password
-- and the rights. Run it from the project folder (PowerShell, one line):
--   Get-Content deploy\qa-readonly.sql | docker compose -f docker-compose.server.yml exec -T db psql -v ON_ERROR_STOP=1 -v qa_password=ПАРОЛА -U sis -d sis
-- (Linux/Mac: ... exec -T db psql ... < deploy/qa-readonly.sql)
-- Step by step: docs/qa-database.md

SELECT 'CREATE ROLE qa' WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'qa') \gexec

ALTER ROLE qa WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD :'qa_password';
-- Every query of this user is read-only, even if a SELECT right is ever granted by mistake.
ALTER ROLE qa SET default_transaction_read_only = on;
ALTER ROLE qa SET statement_timeout = '30s';
ALTER ROLE qa CONNECTION LIMIT 5;

GRANT CONNECT ON DATABASE :"DBNAME" TO qa;
GRANT USAGE ON SCHEMA public TO qa;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO qa;
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO qa;
-- Tables added later by migrations become readable too.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO qa;

-- Hidden: these let someone log in as another person (sessions, login codes, push keys) or hold visitors' addresses.
REVOKE ALL ON django_session, accounts_logincode, push_pushsubscription, cache_table FROM qa;
-- Staff accounts are visible, their password hashes are not.
REVOKE ALL ON auth_user FROM qa;
GRANT SELECT (id, username, first_name, last_name, email, is_staff, is_active, is_superuser,
              last_login, date_joined) ON auth_user TO qa;
