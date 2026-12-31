BEGIN;
DO $guard$
DECLARE f regprocedure := 'public.complete_evaluation_v2_guarded(uuid,jsonb,jsonb,text,jsonb,jsonb,uuid,uuid,bigint)'::regprocedure;
BEGIN
  IF md5(pg_get_functiondef(f)) IS DISTINCT FROM '29ba9f2bab6b1836e1b9709c2d69b72e'
     OR NOT EXISTS (SELECT FROM pg_proc WHERE oid=f AND proowner='postgres'::regrole AND proacl::text='{postgres=X/postgres,service_role=X/postgres}')
  THEN RAISE EXCEPTION 'rollback refused, function or permissions changed'; END IF;
END $guard$;
DO $guard$
DECLARE f regprocedure := 'public.ce_stop_invalidated_job_v1(uuid,uuid,uuid,uuid,integer,bigint,text,text,text)'::regprocedure;
BEGIN
  IF md5(pg_get_functiondef(f)) IS DISTINCT FROM 'ec182a4850eb19182af97353e0bce813'
     OR NOT EXISTS (SELECT FROM pg_proc WHERE oid=f AND proowner='postgres'::regrole AND proacl::text='{postgres=X/postgres,service_role=X/postgres}')
  THEN RAISE EXCEPTION 'rollback refused, function or permissions changed'; END IF;
END $guard$;
DROP FUNCTION public.complete_evaluation_v2_guarded(uuid,jsonb,jsonb,text,jsonb,jsonb,uuid,uuid,bigint);
DROP FUNCTION public.ce_stop_invalidated_job_v1(uuid,uuid,uuid,uuid,integer,bigint,text,text,text);
COMMIT;
