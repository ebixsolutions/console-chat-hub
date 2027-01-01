BEGIN;
SET LOCAL lock_timeout='5s';
DO $guard$
BEGIN
 IF (SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') FROM pg_proc WHERE oid='public.r6_ticket_channel(uuid)'::regprocedure) IS DISTINCT FROM '81142704986d94771e01b3f831bbb4da27227127e239ed121fe6af5f610cdd2f' THEN RAISE EXCEPTION 'R6 rollback drift';END IF;
 IF (SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') FROM pg_proc WHERE oid='public.r6_setting_audit()'::regprocedure) IS DISTINCT FROM 'ed27f494f425ba27b6ebb231564a6448267948ebf01ea87623201dac6a8569f4' THEN RAISE EXCEPTION 'R6 rollback drift';END IF;
 IF (SELECT count(*) FROM pg_trigger WHERE tgfoid='public.r6_setting_audit()'::regprocedure AND
 (tgname,tgrelid) IN (('r6_audit_channel','public.channel_config'::regclass),('r6_audit_widget','public.widget_config'::regclass)))<>2 THEN RAISE EXCEPTION 'R6 triggers drift';END IF;
END $guard$;
DROP TRIGGER r6_audit_channel ON public.channel_config;
DROP TRIGGER r6_audit_widget ON public.widget_config;
DROP FUNCTION public.r6_setting_audit();
DROP FUNCTION public.r6_ticket_channel(uuid);
COMMIT;
