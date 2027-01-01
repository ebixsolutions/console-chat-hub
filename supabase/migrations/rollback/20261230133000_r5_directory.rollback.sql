BEGIN;
DO $$ BEGIN IF (SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') FROM pg_proc WHERE oid='public.r5_agent_directory()'::regprocedure) IS DISTINCT FROM '9a80a2ec85eee9e840b920e3631cbb264945e3b2ba355e8a8b26c616a234a673' THEN RAISE EXCEPTION 'directory drift'; END IF; END $$;
DROP FUNCTION public.r5_agent_directory();
COMMIT;
