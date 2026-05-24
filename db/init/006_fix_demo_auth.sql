-- Drop FK on access_requests.user_id to support mock auth during demo phase.
-- Real JWT auth + user table lookup will restore this constraint later.
ALTER TABLE access_requests DROP CONSTRAINT IF EXISTS access_requests_user_id_fkey;
