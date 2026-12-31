BEGIN;
DO $guard$
DECLARE f regprocedure := 'public.recall_message_tx(uuid,uuid,uuid,uuid,text)'::regprocedure;
BEGIN
  IF md5(pg_get_functiondef(f)) IS DISTINCT FROM '2338a361dfd0a52f01d9a8cd19e62375'
     OR NOT EXISTS (SELECT FROM pg_proc WHERE oid=f AND proowner='postgres'::regrole AND proacl::text='{postgres=X/postgres,service_role=X/postgres}')
  THEN RAISE EXCEPTION 'rollback refused, function or permissions changed'; END IF;
END $guard$;
DROP FUNCTION public.recall_message_tx(uuid,uuid,uuid,uuid,text);
COMMIT;
