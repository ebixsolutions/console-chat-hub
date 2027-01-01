-- Offline draft. Additive only. No broader channel grants.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $guard$
BEGIN
 IF to_regprocedure('public.r6_ticket_channel(uuid)') IS NOT NULL
 OR to_regprocedure('public.r6_setting_audit()') IS NOT NULL
 OR (SELECT count(*) FROM pg_class WHERE oid IN ('public.channel_config'::regclass,'public.widget_config'::regclass,'public.conversations'::regclass) AND relrowsecurity)<>3
 OR NOT EXISTS(SELECT FROM pg_policies WHERE schemaname='public' AND tablename='channel_config' AND policyname='channel_config_read')
 OR NOT EXISTS(SELECT FROM pg_attribute WHERE attrelid='public.audit_log'::regclass AND attname='diff' AND atttypid='jsonb'::regtype AND NOT attisdropped)
 THEN RAISE EXCEPTION 'R6 schema drift';END IF;
END $guard$;
CREATE FUNCTION public.r6_ticket_channel(p_ticket uuid) RETURNS TABLE(id uuid,name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
 SELECT ch.id,ch.name::text FROM public.conversations t
 JOIN public.channel_config ch ON ch.id=t.channel_config_id AND ch.company_id=t.company_id
 JOIN public.company co ON co.id=t.company_id AND co.is_active
 WHERE t.id=p_ticket AND EXISTS (
 SELECT FROM public.company_membership m JOIN public.agent_profile ap ON ap.user_id=m.user_id
 WHERE m.user_id=auth.uid() AND m.company_id=t.company_id AND m.is_active AND ap.status='active'
 AND m.role::text IN ('agent','supervisor','admin'))
 AND NOT EXISTS(SELECT FROM public.company_membership x WHERE x.user_id=auth.uid() AND x.is_active AND x.company_id<>t.company_id)
$fn$;
REVOKE ALL ON FUNCTION public.r6_ticket_channel(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.r6_ticket_channel(uuid) TO authenticated;
CREATE FUNCTION public.r6_setting_audit() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
-- SECURITY DEFINER changes current_user. Preserve the effective SET ROLE;
-- only a connection without SET ROLE falls back to its actual login.
DECLARE caller_role text := coalesce(nullif(current_setting('role', true),'none'), session_user::text);
 actor_kind text := 'agent';
 tenant uuid; actor uuid; changes jsonb; keys text[]; link record;
BEGIN
 IF TG_TABLE_SCHEMA<>'public' OR TG_OP<>'UPDATE' THEN RAISE EXCEPTION 'unexpected trigger'; END IF;
 IF TG_TABLE_NAME='channel_config' THEN
   tenant:=NEW.company_id;
   IF OLD.company_id IS NOT NULL AND OLD.company_id IS DISTINCT FROM tenant THEN RAISE EXCEPTION 'company mismatch';END IF;
   keys:=ARRAY['name','allowed_origins','is_active','company_id','widget_config_id'];
 ELSIF TG_TABLE_NAME='widget_config' THEN
   FOR link IN SELECT company_id FROM public.channel_config WHERE widget_config_id=NEW.id ORDER BY id FOR SHARE LOOP
     IF link.company_id IS NULL OR (tenant IS NOT NULL AND tenant<>link.company_id) THEN RAISE EXCEPTION 'widget scope mismatch';END IF;
     tenant:=link.company_id;
   END LOOP;
   keys:=ARRAY['header_title','welcome_message','placeholder_text','primary_color','logo_url','is_active','appearance_theme','launcher_icon'];
 ELSE RAISE EXCEPTION 'unexpected table';END IF;
 IF tenant IS NULL THEN RAISE EXCEPTION 'settings tenant required'; END IF;
 IF auth.uid() IS NULL THEN
   IF caller_role NOT IN ('postgres','service_role') THEN
     RAISE EXCEPTION 'maintenance role required' USING ERRCODE='42501';
   END IF;
   actor_kind := 'system';
 ELSE
 SELECT ap.id INTO actor FROM public.company_membership m
 JOIN public.company co ON co.id=m.company_id
 JOIN public.agent_profile ap ON ap.user_id=m.user_id
 WHERE m.company_id=tenant AND m.user_id=auth.uid() AND m.is_active AND m.role::text='admin'
 AND co.is_active AND ap.status='active' FOR SHARE OF m,co,ap;
 IF actor IS NULL THEN RAISE EXCEPTION 'settings admin required' USING ERRCODE='42501';END IF;
 END IF;
 SELECT coalesce(jsonb_object_agg(k,jsonb_build_object('before',to_jsonb(OLD)->k,'after',to_jsonb(NEW)->k)),'{}'::jsonb)
 INTO changes FROM unnest(keys) AS k WHERE to_jsonb(OLD)->k IS DISTINCT FROM to_jsonb(NEW)->k;
 INSERT INTO public.audit_log(actor_id,actor_type,action,resource_type,resource_id,diff,created_at)
 VALUES(actor,actor_kind,'settings_update',TG_TABLE_NAME,NEW.id,jsonb_build_object('company_id',tenant,'changes',changes),now());
 IF NOT FOUND THEN RAISE EXCEPTION 'audit missing'; END IF;
 RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.r6_setting_audit() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER r6_audit_channel AFTER UPDATE OF name,allowed_origins,is_active,company_id,widget_config_id ON public.channel_config FOR EACH ROW EXECUTE FUNCTION public.r6_setting_audit();
CREATE TRIGGER r6_audit_widget AFTER UPDATE OF header_title,welcome_message,placeholder_text,primary_color,logo_url,is_active,appearance_theme,launcher_icon ON public.widget_config FOR EACH ROW EXECUTE FUNCTION public.r6_setting_audit();
COMMIT;
