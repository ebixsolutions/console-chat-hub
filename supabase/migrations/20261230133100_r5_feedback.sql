BEGIN;
SET LOCAL lock_timeout='5s';
LOCK TABLE public.feedback_automation_config IN SHARE ROW EXCLUSIVE MODE;
CREATE SCHEMA r5_feedback;
REVOKE ALL ON SCHEMA r5_feedback FROM PUBLIC,anon,authenticated;
CREATE TABLE r5_feedback.settings(
 company_id uuid PRIMARY KEY REFERENCES public.company(id),
 id uuid UNIQUE NOT NULL DEFAULT gen_random_uuid(),
 is_active boolean NOT NULL DEFAULT false,
 delay_minutes integer NOT NULL DEFAULT 1440,
 disabled_at timestamptz,
 revision bigint NOT NULL DEFAULT 0,
 config jsonb NOT NULL
);
CREATE TABLE r5_feedback.platform(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 public_app_base_url text CHECK(public_app_base_url ~ '^https://[a-zA-Z0-9][-a-zA-Z0-9.]*[a-zA-Z0-9]$'));
INSERT INTO r5_feedback.platform DEFAULT VALUES;
CREATE TABLE r5_feedback.forms(request_id uuid PRIMARY KEY,company_id uuid NOT NULL,ticket uuid NOT NULL,session_id uuid NOT NULL,
 channel_id uuid NOT NULL,kind text NOT NULL,form jsonb NOT NULL,thanks text NOT NULL,low text NOT NULL);
CREATE TABLE r5_feedback.backup(fn regprocedure PRIMARY KEY,definition text,acl aclitem[],owner_id oid,after_hash text);
ALTER TABLE public.feedback_request ADD COLUMN survey_result jsonb;
ALTER TABLE r5_feedback.settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE r5_feedback.platform ENABLE ROW LEVEL SECURITY;
ALTER TABLE r5_feedback.forms ENABLE ROW LEVEL SECURITY;
ALTER TABLE r5_feedback.backup ENABLE ROW LEVEL SECURITY;
CREATE POLICY r5_hide_legacy ON public.feedback_automation_config AS RESTRICTIVE FOR ALL TO authenticated,anon USING(false) WITH CHECK(false);
CREATE POLICY r5_no_client_insert ON public.feedback_request AS RESTRICTIVE FOR INSERT TO authenticated,anon WITH CHECK(false);
CREATE POLICY r5_no_client_update ON public.feedback_request AS RESTRICTIVE FOR UPDATE TO authenticated,anon USING(false) WITH CHECK(false);
CREATE POLICY r5_no_client_delete ON public.feedback_request AS RESTRICTIVE FOR DELETE TO authenticated,anon USING(false);
CREATE POLICY r5_scope_read ON public.feedback_request AS RESTRICTIVE FOR SELECT TO authenticated,anon USING(
 EXISTS(SELECT 1 FROM public.conversations c JOIN public.company_membership cm ON cm.company_id=c.company_id
 JOIN public.company co ON co.id=c.company_id AND co.is_active
 WHERE c.id=feedback_request.conversation_id AND cm.user_id=auth.uid() AND cm.is_active));
DO $$ BEGIN
 IF (SELECT count(*) FROM public.feedback_automation_config WHERE trigger_event='conversation_resolved')<>1
 OR EXISTS(SELECT FROM pg_class WHERE oid IN ('public.feedback_automation_config'::regclass,'public.feedback_request'::regclass) AND NOT relrowsecurity)
 THEN RAISE EXCEPTION 'unexpected seed or RLS'; END IF;
END $$;
-- The legacy row remains intact. Remove personal updater data and never activate email delivery.
CREATE FUNCTION r5_feedback.seed(s jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT (coalesce(s,'{}'::jsonb)-'updated_by'-'updated_at'-'revision') ||
 jsonb_build_object('channels_enabled',CASE WHEN s->'channels_enabled' ? 'website_widget' THEN '["website_widget"]'::jsonb ELSE '[]'::jsonb END,
 'rating_type',coalesce(s->>'rating_type','stars_1_5'),
 'message_templates',coalesce(nullif(s->'message_templates','null'::jsonb),$templates${"stars_1_5": {"subject": "Please rate your recent service experience", "bodyEn": "Thank you for contacting us! Please rate your service experience from 1 to 5 stars.", "bodyZh": "感謝您聯絡我們！請為今次的服務體驗評分（1至5星）。", "ctaEn": "Rate Now", "thankEn": "Thank you for your feedback! We'll use your rating to improve our service.", "thankZh": "感謝您的評分！我們會利用您的意見改善服務。", "lowRatingEn": "We're sorry to hear that. A member of our team will contact you within 24 hours.", "lowRatingZh": "我們非常抱歉！我們的客服將在24小時內聯絡您跟進。"}, "csat": {"subject": "How satisfied were you with our service?", "bodyEn": "Please rate your satisfaction: Very Satisfied / Satisfied / Neutral / Dissatisfied / Very Dissatisfied.", "bodyZh": "請評估您的滿意度：非常滿意 / 滿意 / 一般 / 不滿意 / 非常不滿意。", "ctaEn": "Rate Now", "thankEn": "Thank you for your CSAT feedback!", "thankZh": "感謝您的 CSAT 評分！", "lowRatingEn": "We apologise and will follow up with you.", "lowRatingZh": "我們深感抱歉，將盡快跟進。"}, "nps": {"subject": "Would you recommend us to a friend?", "bodyEn": "On a scale of 0–10, how likely are you to recommend our service to a friend or colleague?", "bodyZh": "以0至10分，您有多大可能向朋友或同事推薦我們的服務？", "ctaEn": "Rate Now", "thankEn": "Thank you for your NPS feedback!", "thankZh": "感謝您的 NPS 評分！", "lowRatingEn": "We are sorry to hear this. We will reach out to understand your concerns.", "lowRatingZh": "我們很遺憾聽到這個消息，將主動聯絡了解您的想法。"}, "thumbs": {"subject": "Quick feedback on your recent support", "bodyEn": "Was your issue resolved? 👍 Yes / 👎 No", "bodyZh": "您的問題有被解決嗎？👍 是 / 👎 否", "ctaEn": "Give Feedback", "thankEn": "Thanks for your quick feedback!", "thankZh": "感謝您的快速回饋！", "lowRatingEn": "Sorry about that! We will look into your case.", "lowRatingZh": "非常抱歉！我們將跟進您的個案。"}, "ces": {"subject": "How easy was it to resolve your issue?", "bodyEn": "How easy was it to resolve your issue? 1 (Very Difficult) — 7 (Very Easy).", "bodyZh": "請評估解決問題的容易程度：1（非常困難）— 7（非常容易）。", "ctaEn": "Rate Now", "thankEn": "Thank you for your CES feedback!", "thankZh": "感謝您的 CES 評分！", "lowRatingEn": "We will work on making things easier for you.", "lowRatingZh": "我們將努力讓流程更加順暢。"}, "survey": {"subject": "We value your feedback — Quick Survey", "bodyEn": "Please take 2 minutes to complete our short survey.", "bodyZh": "請花2分鐘完成我們的短問卷。", "ctaEn": "Start Survey", "thankEn": "Thank you for completing the survey!", "thankZh": "感謝您完成問卷！", "lowRatingEn": "We appreciate your detailed feedback.", "lowRatingZh": "感謝您的詳細意見。"}}$templates$::jsonb),
 'survey_questions',coalesce(nullif(s->'survey_questions','null'::jsonb),$survey$[{"id": 1, "text": "Overall service rating", "type": "rating", "fixed": true}, {"id": 2, "text": "Was your issue fully resolved?", "type": "yes_no", "fixed": true}, {"id": 3, "text": "What can we improve?", "type": "text", "fixed": true}, {"id": 4, "text": "", "type": "text", "fixed": false}, {"id": 5, "text": "", "type": "text", "fixed": false}]$survey$::jsonb))
$$;
INSERT INTO r5_feedback.settings(company_id,is_active,delay_minutes,config)
 SELECT c.id,coalesce(f.is_active,false),coalesce(f.delay_minutes,1440),r5_feedback.seed(f.config)
 FROM public.company c CROSS JOIN public.feedback_automation_config f WHERE f.trigger_event='conversation_resolved';
-- CES scores count 7 as best. Correct saved copies of the old default wording only.
UPDATE r5_feedback.settings SET config=jsonb_set(config,'{message_templates,ces,bodyEn}',to_jsonb('How easy was it to resolve your issue? 1 (Very Difficult) — 7 (Very Easy).'::text)) WHERE config#>>'{message_templates,ces,bodyEn}'='Rate the effort required to resolve your issue: 1 (Very Easy) — 7 (Very Difficult).';
UPDATE r5_feedback.settings SET config=jsonb_set(config,'{message_templates,ces,bodyZh}',to_jsonb('請評估解決問題的容易程度：1（非常困難）— 7（非常容易）。'::text)) WHERE config#>>'{message_templates,ces,bodyZh}'='請評估解決問題所需的努力程度：1（非常容易）— 7（非常困難）。';
CREATE FUNCTION r5_feedback.validate(s jsonb) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE k text; field text; q jsonb; i int:=0; kinds text[]:=ARRAY['stars_1_5','nps','csat','ces','thumbs','survey'];
BEGIN
 IF (s->'channels_enabled' IN ('[]'::jsonb,'["website_widget"]'::jsonb)
 AND s->>'rating_type'=ANY(kinds) AND jsonb_typeof(s->'survey_questions')='array'
 AND jsonb_array_length(s->'survey_questions')=5 AND octet_length(s::text)<65536) IS NOT TRUE THEN RETURN false; END IF;
 FOREACH k IN ARRAY kinds LOOP
  FOREACH field IN ARRAY ARRAY['subject','bodyEn','bodyZh','ctaEn','thankEn','thankZh','lowRatingEn','lowRatingZh'] LOOP
   IF (jsonb_typeof(s#>ARRAY['message_templates',k,field])='string'
    AND (s#>>ARRAY['message_templates',k,field]) ~ '[^[:space:]　]' AND length(s#>>ARRAY['message_templates',k,field])<=2000) IS NOT TRUE THEN RETURN false; END IF;
  END LOOP;
 END LOOP;
 FOR q IN SELECT value FROM jsonb_array_elements(s->'survey_questions') LOOP
  i:=i+1;
  IF (q->'id'=to_jsonb(i) AND jsonb_typeof(q->'text')='string' AND length(q->>'text')<=500
    AND q->>'type' IN ('text','rating','yes_no') AND (i>3 OR q=($survey$[{"id": 1, "text": "Overall service rating", "type": "rating", "fixed": true}, {"id": 2, "text": "Was your issue fully resolved?", "type": "yes_no", "fixed": true}, {"id": 3, "text": "What can we improve?", "type": "text", "fixed": true}, {"id": 4, "text": "", "type": "text", "fixed": false}, {"id": 5, "text": "", "type": "text", "fixed": false}]$survey$::jsonb -> (i-1)))) IS NOT TRUE THEN RETURN false; END IF;
 END LOOP;
 RETURN true;
END $$;
CREATE FUNCTION public.r5_feedback_settings(p_company uuid,p_patch jsonb DEFAULT NULL) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a uuid; s r5_feedback.settings; cfg jsonb; d int; active boolean;
BEGIN
 SELECT ap.id INTO a FROM public.company_membership m JOIN public.company c ON c.id=m.company_id
 JOIN public.agent_profile ap ON ap.user_id=m.user_id
 WHERE m.user_id=auth.uid() AND m.company_id=p_company AND m.is_active AND c.is_active AND ap.status='active'
 AND m.role::text IN ('admin','supervisor') AND NOT EXISTS(SELECT 1 FROM public.company_membership x WHERE x.user_id=m.user_id AND x.is_active AND x.company_id<>m.company_id)
 FOR SHARE OF m,c,ap;
 IF a IS NULL THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT s FROM r5_feedback.settings WHERE company_id=p_company FOR UPDATE;
 IF p_patch IS NOT NULL THEN
  cfg:=p_patch->'config';d:=(p_patch->>'delay_minutes')::integer;active:=(p_patch->>'is_active')::boolean;
  IF s.revision IS DISTINCT FROM (cfg->>'revision')::bigint THEN RAISE EXCEPTION 'stale_config'; END IF;
  IF active IS NULL OR d IS NULL OR (d<>0 AND d NOT BETWEEN 1440 AND 43200)
    OR NOT r5_feedback.validate(cfg) OR (active AND cfg->'channels_enabled'='[]'::jsonb)
    THEN RAISE EXCEPTION 'invalid_feedback_config'; END IF;
  UPDATE r5_feedback.settings SET is_active=active,disabled_at=CASE WHEN NOT active THEN clock_timestamp() ELSE s.disabled_at END,delay_minutes=d,revision=s.revision+1,
   config=(cfg-'revision'-'updated_by')||jsonb_build_object('updated_by',a,'updated_at',now())
   WHERE company_id=p_company RETURNING * INTO s;
  INSERT INTO public.audit_log(actor_id,actor_type,action,resource_type,resource_id,diff)
   VALUES(a,'agent','update_feedback_config','feedback_automation_config',s.id,jsonb_build_object('company_id',p_company,'revision',s.revision));
 END IF;
 RETURN to_jsonb(s)||jsonb_build_object('name','Feedback','trigger_event','conversation_resolved','config',s.config||jsonb_build_object('revision',s.revision));
END $$;
CREATE FUNCTION public.r5_feedback_state(p_ticket uuid) RETURNS text LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT coalesce((SELECT CASE WHEN delivery_status='delivery_failed' THEN 'failed' ELSE 'scheduled' END FROM public.feedback_request
 WHERE conversation_id=p_ticket ORDER BY created_at DESC LIMIT 1),'inactive')
$$;
REVOKE ALL ON FUNCTION public.r5_feedback_state(uuid), public.r5_feedback_settings(uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.r5_feedback_state(uuid), public.r5_feedback_settings(uuid,jsonb) TO authenticated;
CREATE FUNCTION r5_feedback.company_seed() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 INSERT INTO r5_feedback.settings(company_id,config) VALUES(NEW.id,r5_feedback.seed('{}'));
 RETURN NULL;
END $$;
CREATE TRIGGER r5_new_company AFTER INSERT ON public.company FOR EACH ROW EXECUTE FUNCTION r5_feedback.company_seed();
-- One lock order for inline delivery and cron: ticket, settings, request.
CREATE FUNCTION r5_feedback.deliver(p_id uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c public.conversations; s r5_feedback.settings; r public.feedback_request;
 origin text; raw text; lang text; suffix text; tpl jsonb; questions jsonb:='[]'; payload jsonb; q jsonb;
BEGIN
 SELECT * INTO c FROM public.conversations WHERE id=(SELECT conversation_id FROM public.feedback_request WHERE id=p_id) FOR UPDATE;
 IF NOT FOUND OR public.c3_uat_learning_excluded(c.id) THEN RETURN 'skip'; END IF;
 SELECT * INTO s FROM r5_feedback.settings WHERE company_id=c.company_id FOR SHARE;
 SELECT * INTO r FROM public.feedback_request WHERE id=p_id AND conversation_id=c.id AND status='pending' AND sent_at IS NULL
   AND response_token_hash IS NULL AND (delivery_status='pending' OR (delivery_status='token_generated' AND updated_at<now()-interval '5 minutes'))
   AND coalesce(scheduled_at,created_at)<=now() FOR UPDATE;
 IF NOT FOUND THEN RETURN 'skip'; END IF;
 IF c.status IS DISTINCT FROM 'resolved' OR s.is_active IS NOT TRUE OR r.created_at<=s.disabled_at OR r.channel IS DISTINCT FROM 'website_widget'
    OR s.config->'channels_enabled' IS DISTINCT FROM '["website_widget"]'::jsonb
    OR r.rating_type IS DISTINCT FROM (s.config->>'rating_type') OR
    (r.visitor_session_id IS NOT NULL AND r.visitor_session_id IS DISTINCT FROM c.visitor_session_id)
    OR NOT EXISTS(SELECT 1 FROM public.visitor_session vs JOIN public.channel_config ch ON ch.id=vs.channel_config_id
       JOIN public.company co ON co.id=ch.company_id WHERE vs.id=c.visitor_session_id AND ch.id=c.channel_config_id
       AND ch.company_id=c.company_id AND co.is_active AND ch.is_active AND ch.channel_type='web_widget' FOR SHARE OF vs,ch,co)
 THEN
  UPDATE public.feedback_request SET status='skipped',updated_at=now() WHERE id=p_id;
  RETURN 'skip';
 END IF;
 SELECT public_app_base_url INTO origin FROM r5_feedback.platform WHERE singleton FOR SHARE;
 IF origin IS NULL OR NOT r5_feedback.validate(s.config) THEN
  UPDATE public.feedback_request SET delivery_status='delivery_failed',delivery_error_type='config_error',updated_at=now() WHERE id=p_id;
  RETURN 'failed';
 END IF;
 -- conversations.language is often unset; then use the customer's own latest wording.
 lang:=CASE WHEN lower(c.language) ~ '^(zh|yue)' THEN 'zh' WHEN nullif(btrim(c.language),'') IS NOT NULL THEN 'en'
  WHEN (SELECT m.content ~ '[\u4e00-\u9fff]' AND m.content !~ '[\u3040-\u30ff\uac00-\ud7af]' FROM public.messages m
   WHERE m.conversation_id=c.id AND m.role='visitor' AND m.is_recalled IS NOT TRUE AND m.content ~ '[A-Za-z\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]'
   ORDER BY m.created_at DESC,m.id DESC LIMIT 1) THEN 'zh' ELSE 'en' END;
 suffix:=CASE WHEN lang='zh' THEN 'Zh' ELSE 'En' END;
 tpl:=s.config->'message_templates'->r.rating_type;
 IF r.rating_type='survey' THEN
  FOR q IN SELECT value FROM jsonb_array_elements(s.config->'survey_questions') LOOP
   IF btrim(q->>'text')='' THEN CONTINUE; END IF;
   IF lang='zh' AND (q->>'id')::int<=3 THEN
     q:=jsonb_set(q,'{text}',to_jsonb((ARRAY['整體服務評分','你的問題是否已完全解決？','我們可以怎樣改善？'])[(q->>'id')::int]));
   END IF;
   questions:=questions||jsonb_build_array(q);
  END LOOP;
 END IF;
 payload:=jsonb_build_object('lang',lang,'rating_type',r.rating_type,'body',tpl->>('body'||suffix),'questions',questions);
 INSERT INTO r5_feedback.forms VALUES(p_id,c.company_id,c.id,c.visitor_session_id,c.channel_config_id,r.rating_type,payload,
   tpl->>('thank'||suffix),tpl->>('lowRating'||suffix));
 raw:=encode(extensions.gen_random_bytes(32),'hex');
 INSERT INTO public.messages(conversation_id,role,content,content_type,status,metadata)
 VALUES(c.id,'system',payload->>'body','text','delivered',jsonb_build_object('feedback_request',true,'feedback_request_id',p_id,
 'response_route','feedback_request','feedback_link',origin||'/feedback?token='||raw,
 'feedback_cta',CASE WHEN lang='zh' THEN coalesce(nullif(tpl->>'ctaZh',''),'立即評分') ELSE tpl->>'ctaEn' END,
 'rating_type',r.rating_type,'contract_version','R5'));
 UPDATE public.feedback_request SET response_token_hash=encode(sha256(convert_to(raw,'UTF8')),'hex'),
 token_created_at=now(),token_expires_at=now()+interval '7 days',sent_at=now(),delivery_status='sent',delivery_error_type=NULL,updated_at=now() WHERE id=p_id;
 RETURN 'sent';
END $$;
CREATE FUNCTION r5_feedback.immediate() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.c3_uat_config_id IS NULL AND NEW.scheduled_at<=now() THEN
  BEGIN
   PERFORM r5_feedback.deliver(NEW.id);
  EXCEPTION WHEN OTHERS THEN
   RAISE LOG 'R5 delivery deferred, SQLSTATE %', SQLSTATE;
  END;
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER r5_immediate AFTER INSERT ON public.feedback_request FOR EACH ROW EXECUTE FUNCTION r5_feedback.immediate();
CREATE FUNCTION r5_feedback.reopen() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT public.c3_uat_learning_excluded(NEW.id) THEN
  UPDATE public.feedback_request SET status='skipped',updated_at=now() WHERE conversation_id=NEW.id AND status='pending' AND c3_uat_config_id IS NULL;
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER r5_reopen AFTER UPDATE OF status ON public.conversations FOR EACH ROW
 WHEN (OLD.status='resolved' AND NEW.status IS DISTINCT FROM 'resolved') EXECUTE FUNCTION r5_feedback.reopen();
CREATE FUNCTION public.r5_feedback_response(p_token_hash text,p_describe boolean,p_rating integer,p_feedback_text text,p_answers jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c public.conversations; r public.feedback_request; f r5_feedback.forms; q jsonb; answer text; answers jsonb:='[]';
 invalid jsonb:=jsonb_build_object('result','invalid_or_expired_token'); bad jsonb:=jsonb_build_object('result','invalid_rating'); result jsonb;
BEGIN
 SELECT * INTO c FROM public.conversations WHERE id=(SELECT conversation_id FROM public.feedback_request WHERE response_token_hash=p_token_hash) FOR UPDATE;
 IF NOT FOUND THEN RETURN invalid; END IF;
 SELECT * INTO r FROM public.feedback_request WHERE response_token_hash=p_token_hash AND conversation_id=c.id
 AND status='pending' AND token_used_at IS NULL AND token_expires_at>clock_timestamp() AND delivery_status='sent' FOR UPDATE;
 IF NOT FOUND THEN RETURN invalid; END IF;
 SELECT * INTO f FROM r5_feedback.forms WHERE request_id=r.id;
 IF NOT FOUND THEN
  -- Existing sent invitations keep their previous rating contract, including synthetic fixtures.
  IF p_describe THEN RETURN jsonb_build_object('result','form','form',jsonb_build_object('rating_type',r.rating_type,'body','Feedback','lang','en','questions','[]'::jsonb)); END IF;
 ELSE
  IF c.status IS DISTINCT FROM 'resolved' OR c.id<>f.ticket OR c.company_id IS DISTINCT FROM f.company_id
    OR c.channel_config_id IS DISTINCT FROM f.channel_id OR c.visitor_session_id IS DISTINCT FROM f.session_id
    OR r.visitor_session_id IS DISTINCT FROM f.session_id OR f.kind<>r.rating_type
    OR NOT EXISTS(SELECT FROM public.channel_config ch JOIN public.company co ON co.id=ch.company_id
       JOIN public.visitor_session vs ON vs.channel_config_id=ch.id WHERE co.is_active AND ch.is_active AND ch.id=f.channel_id AND co.id=f.company_id AND vs.id=f.session_id FOR SHARE OF ch,co,vs)
    THEN RETURN invalid; END IF;
  IF p_describe THEN RETURN jsonb_build_object('result','form','form',f.form); END IF;
  IF jsonb_typeof(p_answers) IS DISTINCT FROM 'object' OR octet_length(p_answers::text)>16000 OR EXISTS(
    SELECT FROM jsonb_object_keys(p_answers) k WHERE NOT EXISTS(SELECT FROM jsonb_array_elements(f.form->'questions') a WHERE a->>'id'=k))
    THEN RETURN bad; END IF;
  FOR q IN SELECT value FROM jsonb_array_elements(f.form->'questions') LOOP
   answer:=coalesce(p_answers->>(q->>'id'),'');
   IF length(answer)>500 OR (q->>'type'='rating' AND answer !~ '^[1-5]$')
    OR (q->>'type'='yes_no' AND answer NOT IN ('yes','no'))
    OR (q->>'id'='1' AND answer IS DISTINCT FROM p_rating::text)
    OR (p_answers ? (q->>'id') AND jsonb_typeof(p_answers->(q->>'id'))<>'string') THEN RETURN bad; END IF;
   answers:=answers||jsonb_build_array(jsonb_build_object('question',q->>'text','answer',answer));
  END LOOP;
 END IF;
 IF p_rating IS NULL OR length(p_feedback_text)>2000 THEN RETURN bad; END IF;
 result:=public.submit_feedback_response_tx(p_token_hash,p_rating,p_feedback_text);
 IF result->>'result'<>'success' THEN RETURN result; END IF;
 IF f.request_id IS NULL THEN RETURN result||jsonb_build_object('message','Thank you for your feedback.'); END IF;
 IF r.rating_type='survey' THEN UPDATE public.feedback_request SET survey_result=answers WHERE id=r.id; END IF;
 RETURN result||jsonb_build_object('message',CASE WHEN p_rating<=CASE r.rating_type WHEN 'nps' THEN 6 WHEN 'thumbs' THEN 0 WHEN 'ces' THEN 3 ELSE 2 END THEN f.low ELSE f.thanks END);
END $$;
REVOKE ALL ON FUNCTION public.r5_feedback_response(text,boolean,integer,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.r5_feedback_response(text,boolean,integer,text,jsonb) TO service_role;
INSERT INTO r5_feedback.backup SELECT oid,pg_get_functiondef(oid),proacl,proowner,'822271ef0a4897bd0f90beeed05b2f6c4908decd42fa27bacab0a6a5b6189a84' FROM pg_proc WHERE oid='public.set_conversation_resolution_tx(uuid,uuid,uuid,uuid,text,text)'::regprocedure AND encode(sha256(convert_to(prosrc,'UTF8')),'hex')='1ac3ff7ec969e10aea7c1b3801bef9a51cfcd3c6c2d94c8ccfd8895d4fe392e3';
DO $$ BEGIN IF NOT EXISTS(SELECT FROM r5_feedback.backup WHERE fn='public.set_conversation_resolution_tx(uuid,uuid,uuid,uuid,text,text)'::regprocedure) THEN RAISE EXCEPTION 'unexpected version: set_conversation_resolution_tx(uuid,uuid,uuid,uuid,text,text)'; END IF; END $$;
CREATE OR REPLACE FUNCTION public.set_conversation_resolution_tx(
  p_conversation_id uuid,
  p_company_id uuid,
  p_actor_user_id uuid,
  p_actor_agent_id uuid,
  p_target_state text,
  p_reason text DEFAULT NULL::text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_conv record;
  v_agent record;
  v_role text;
  v_now timestamptz := now();
  v_reason text;
  v_scheduled integer := 0;
BEGIN
  IF p_target_state NOT IN ('resolved','unresolved') THEN
    RETURN jsonb_build_object('result','invalid_target_state');
  END IF;

  SELECT id,user_id,status INTO v_agent
  FROM public.agent_profile
  WHERE id=p_actor_agent_id AND user_id=p_actor_user_id;
  IF NOT FOUND OR v_agent.status IS DISTINCT FROM 'active' THEN
    RETURN jsonb_build_object('result','actor_not_found');
  END IF;

  SELECT cm.role INTO v_role
  FROM public.company_membership cm
  JOIN public.company co ON co.id=cm.company_id AND co.is_active=true
  WHERE cm.user_id=p_actor_user_id AND cm.company_id=p_company_id AND cm.is_active=true
  LIMIT 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('result','tenant_forbidden');
  END IF;

  SELECT id,status,assigned_agent_id,company_id,visitor_session_id
  INTO v_conv
  FROM public.conversations
  WHERE id=p_conversation_id
  FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('result','not_found'); END IF;
  IF v_conv.company_id IS DISTINCT FROM p_company_id THEN
    RETURN jsonb_build_object('result','tenant_forbidden');
  END IF;
  IF COALESCE(v_role,'') NOT IN ('admin','supervisor')
     AND v_conv.assigned_agent_id IS DISTINCT FROM p_actor_agent_id THEN
    RETURN jsonb_build_object('result','not_conversation_owner');
  END IF;

  -- Idempotent repeat: do not create a second request.
  IF v_conv.status IS NOT DISTINCT FROM p_target_state THEN
    RETURN jsonb_build_object(
      'result','already_in_state','conversation_id',p_conversation_id,
      'status',p_target_state,'feedback_scheduled',0
    );
  END IF;

  v_reason := NULLIF(btrim(COALESCE(p_reason,'')),'');
  IF v_reason IS NULL THEN
    v_reason := CASE p_target_state
      WHEN 'resolved' THEN 'Resolve conversation'
      ELSE 'Mark conversation unresolved'
    END;
  ELSE
    v_reason := left(v_reason,1000);
  END IF;

  UPDATE public.conversations
  SET status=p_target_state,updated_at=v_now
  WHERE id=p_conversation_id;

  INSERT INTO public.conversation_status_log(
    conversation_id,old_status,new_status,changed_by,changed_by_type,reason
  ) VALUES (
    p_conversation_id,v_conv.status,p_target_state,p_actor_agent_id,'agent',v_reason
  );

  INSERT INTO public.audit_log(actor_id,actor_type,action,resource_type,resource_id,diff)
  VALUES (
    p_actor_agent_id,'agent',
    CASE p_target_state WHEN 'resolved' THEN 'resolve_conversation' ELSE 'mark_unresolved' END,
    'conversations',p_conversation_id,
    jsonb_build_object(
      'company_id',p_company_id,'old_status',v_conv.status,'new_status',p_target_state,
      'assigned_agent_id',v_conv.assigned_agent_id,'reason',v_reason
    )
  );

  IF p_target_state='resolved' AND NOT public.c3_uat_learning_excluded(p_conversation_id) THEN
    PERFORM 1 FROM public.company_membership m JOIN public.company co ON co.id=m.company_id
      JOIN public.agent_profile ap ON ap.user_id=m.user_id
      WHERE m.user_id=p_actor_user_id AND m.company_id=p_company_id AND m.is_active AND co.is_active
       AND ap.id=p_actor_agent_id AND ap.status='active' AND (m.role::text IN ('admin','supervisor') OR v_conv.assigned_agent_id=p_actor_agent_id)
      FOR SHARE OF m,co,ap;
    IF NOT FOUND THEN RAISE EXCEPTION 'authorization_changed'; END IF;
    PERFORM 1 FROM r5_feedback.settings WHERE company_id=p_company_id FOR SHARE;
    INSERT INTO public.feedback_request(conversation_id,visitor_session_id,request_type,status,scheduled_at,channel,rating_type,config_version_id,delivery_status,created_at,updated_at)
    SELECT p_conversation_id,v_conv.visitor_session_id,
      CASE s.config->>'rating_type' WHEN 'nps' THEN 'nps' WHEN 'survey' THEN 'custom' ELSE 'csat' END,
      'pending',v_now+make_interval(mins=>s.delay_minutes),'website_widget',s.config->>'rating_type',s.id,'pending',v_now,v_now
    FROM r5_feedback.settings s WHERE s.company_id=p_company_id AND s.is_active
      AND s.config->'channels_enabled'='["website_widget"]'::jsonb
      AND NOT EXISTS(SELECT FROM public.feedback_request x WHERE x.conversation_id=p_conversation_id AND x.status IN ('pending','responded'));
    GET DIAGNOSTICS v_scheduled=ROW_COUNT;
  ELSIF p_target_state='resolved' THEN
    -- The conversation row is already locked FOR UPDATE above. Competing resolve
    -- calls for this conversation therefore serialize, making this NOT EXISTS
    -- check + INSERT atomic without rewriting historical duplicate feedback rows.
    INSERT INTO public.feedback_request(
      conversation_id,visitor_session_id,request_type,status,scheduled_at,channel,
      rating_type,config_version_id,delivery_status,created_at,updated_at
    )
    SELECT
      p_conversation_id,
      v_conv.visitor_session_id,
      CASE WHEN COALESCE(cfg.config->>'rating_type','stars_1_5')='nps' THEN 'nps'
           WHEN COALESCE(cfg.config->>'rating_type','stars_1_5')='survey' THEN 'custom'
           ELSE 'csat' END,
      'pending',
      v_now + make_interval(mins => GREATEST(COALESCE(cfg.delay_minutes,0),0)),
      CASE
        WHEN COALESCE(cfg.config->'channels_enabled','[]'::jsonb) ? 'website_widget' THEN 'website_widget'
        WHEN jsonb_array_length(COALESCE(cfg.config->'channels_enabled','[]'::jsonb)) > 0
          THEN cfg.config->'channels_enabled'->>0
        ELSE 'website_widget'
      END,
      COALESCE(NULLIF(cfg.config->>'rating_type',''),'stars_1_5'),
      cfg.id,
      'pending',v_now,v_now
    FROM public.feedback_automation_config cfg
    WHERE cfg.is_active IS TRUE
      AND cfg.trigger_event='conversation_resolved'
      AND NOT EXISTS (
        SELECT 1
        FROM public.feedback_request existing
        WHERE existing.conversation_id=p_conversation_id
          AND existing.config_version_id=cfg.id
      );
    GET DIAGNOSTICS v_scheduled = ROW_COUNT;
  END IF;

  RETURN jsonb_build_object(
    'result','success','conversation_id',p_conversation_id,
    'old_status',v_conv.status,'new_status',p_target_state,
    'feedback_scheduled',v_scheduled
  );
END
$function$;
INSERT INTO r5_feedback.backup SELECT oid,pg_get_functiondef(oid),proacl,proowner,'a4db8810b99f3c1b7a759ac6e6fe1d5ddef01f278ef59f90d4d07c500639f557' FROM pg_proc WHERE oid='public.process_feedback_delivery_batch_tx(integer)'::regprocedure AND encode(sha256(convert_to(prosrc,'UTF8')),'hex')='c17a8d1b984143aa36a7b8aaffa42688b843549f7b50c7f8f0107d54ff4d4272';
DO $$ BEGIN IF NOT EXISTS(SELECT FROM r5_feedback.backup WHERE fn='public.process_feedback_delivery_batch_tx(integer)'::regprocedure) THEN RAISE EXCEPTION 'unexpected version: process_feedback_delivery_batch_tx(integer)'; END IF; END $$;
CREATE OR REPLACE FUNCTION public.process_feedback_delivery_batch_tx(
  p_max_batch integer DEFAULT 20
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE item record; outcome text; total int:=0; sent int:=0; failed int:=0;
BEGIN
 FOR item IN SELECT fr.id FROM public.feedback_request fr JOIN public.conversations c ON c.id=fr.conversation_id
 WHERE fr.status='pending' AND fr.c3_uat_config_id IS NULL AND NOT public.c3_uat_learning_excluded(c.id)
 AND fr.sent_at IS NULL AND fr.response_token_hash IS NULL AND coalesce(fr.scheduled_at,fr.created_at)<=now()
 AND (fr.delivery_status='pending' OR (fr.delivery_status='token_generated' AND fr.updated_at<now()-interval '5 minutes'))
 ORDER BY fr.scheduled_at,fr.id LIMIT greatest(1,least(20,p_max_batch)) FOR UPDATE OF c SKIP LOCKED LOOP
  total:=total+1;
  BEGIN
   outcome:=r5_feedback.deliver(item.id);
   IF outcome='sent' THEN sent:=sent+1; ELSIF outcome='failed' THEN failed:=failed+1; END IF;
  EXCEPTION WHEN OTHERS THEN
   failed:=failed+1;
   UPDATE public.feedback_request SET delivery_status='delivery_failed',delivery_error_type='delivery_completion_failed',updated_at=now()
    WHERE id=item.id AND delivery_status='pending';
  END;
 END LOOP;
 RETURN jsonb_build_object('result','success','contract_version','HF2_DB_DELIVERY_V1','processed',total,'delivered',sent,'failed',failed,'skipped',total-sent-failed);
END
$function$;
INSERT INTO r5_feedback.backup SELECT oid,pg_get_functiondef(oid),proacl,proowner,'6c46a813812024204f1b8d111f46bc41554cd92599f73dd28ea3e28f307771ea' FROM pg_proc WHERE oid='public.rpc_update_feedback_config(uuid,boolean,integer,jsonb)'::regprocedure AND encode(sha256(convert_to(prosrc,'UTF8')),'hex')='66419e3842d759ea1eb66382a4b57db7f5c384fa1020af25de06e2baa5d8642a';
DO $$ BEGIN IF NOT EXISTS(SELECT FROM r5_feedback.backup WHERE fn='public.rpc_update_feedback_config(uuid,boolean,integer,jsonb)'::regprocedure) THEN RAISE EXCEPTION 'unexpected version: rpc_update_feedback_config(uuid,boolean,integer,jsonb)'; END IF; END $$;
CREATE OR REPLACE FUNCTION public.rpc_update_feedback_config(
  p_feedback_config_id uuid,
  p_is_active          boolean DEFAULT NULL,
  p_delay_minutes      integer DEFAULT NULL,
  p_config             jsonb   DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$ BEGIN RAISE EXCEPTION 'legacy_settings_disabled'; END $$;

DO $$ BEGIN IF EXISTS(SELECT FROM r5_feedback.backup b JOIN pg_proc p ON p.oid=b.fn WHERE b.after_hash<>encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') OR b.owner_id<>p.proowner OR b.acl IS DISTINCT FROM p.proacl) THEN RAISE EXCEPTION 'postimage mismatch'; END IF; END $$;
COMMIT;
