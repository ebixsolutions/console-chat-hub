BEGIN;
SET LOCAL lock_timeout='5s';
LOCK TABLE public.feedback_request, public.feedback_automation_config IN SHARE ROW EXCLUSIVE MODE;
DO $$ DECLARE b record; BEGIN
 IF (SELECT count(*) FROM r5_feedback.backup)<>3 THEN RAISE EXCEPTION 'backup incomplete'; END IF;
 FOR b IN SELECT * FROM r5_feedback.backup LOOP
 IF NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=b.fn AND b.after_hash=encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') AND b.owner_id=p.proowner AND b.acl IS NOT DISTINCT FROM p.proacl)
 THEN RAISE EXCEPTION 'revision drift'; END IF;
 EXECUTE b.definition;
 IF pg_get_functiondef(b.fn)<>b.definition THEN RAISE EXCEPTION 'restore failed'; END IF;
 END LOOP;
END $$;
DROP TRIGGER r5_new_company ON public.company;
DROP TRIGGER r5_immediate ON public.feedback_request;
DROP TRIGGER r5_reopen ON public.conversations;
DROP FUNCTION public.r5_feedback_response(text,boolean,integer,text,jsonb),public.r5_feedback_state(uuid),public.r5_feedback_settings(uuid,jsonb);
DROP POLICY r5_hide_legacy ON public.feedback_automation_config;
DROP POLICY r5_no_client_insert ON public.feedback_request;
DROP POLICY r5_no_client_update ON public.feedback_request;
DROP POLICY r5_no_client_delete ON public.feedback_request;
DROP POLICY r5_scope_read ON public.feedback_request;
-- Retain all company settings, forms, and responses. Reconcile before another migration.
ALTER SCHEMA r5_feedback RENAME TO r5_feedback_retained;
COMMIT;
