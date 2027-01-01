-- R6.2 draft. Apply before CE functions. No queue or runtime writes.
BEGIN;
DO $guard$
DECLARE
  fn regprocedure := 'public.ce_dispatch_realtime_evaluation_v1(uuid)'::regprocedure;
  target_def text := $body$CREATE OR REPLACE FUNCTION public.ce_dispatch_realtime_evaluation_v1(p_conversation_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_enqueue jsonb;
  v_job_id uuid;
  v_cfg public.ce_automation_runtime;
  v_token text;
  v_request_id bigint;
begin IF public.widget_control_preview_excluded(p_conversation_id) THEN RETURN jsonb_build_object('result','preview_excluded'); END IF;
  IF (SELECT enabled FROM public.ce_automation_runtime WHERE singleton=true) IS NOT TRUE THEN
    RETURN jsonb_build_object('result','disabled');
  END IF;
  v_enqueue := public.ce_enqueue_current_snapshot_v1(p_conversation_id,'ce_dwell',now());
  if coalesce(v_enqueue->>'result','') not in ('queued','already_queued') then
    return v_enqueue;
  end if;
  v_job_id := nullif(v_enqueue->>'job_id','')::uuid;
  if v_job_id is null then return jsonb_build_object('result','job_id_missing'); end if;
  select * into v_cfg from public.ce_automation_runtime where singleton=true;
  if nullif(trim(coalesce(v_cfg.worker_url,'')),'') is null or v_cfg.worker_secret_id is null then
    return jsonb_build_object('result','worker_not_configured','job_id',v_job_id);
  end if;
  select ds.decrypted_secret into v_token from vault.decrypted_secrets ds where ds.id=v_cfg.worker_secret_id;
  if nullif(coalesce(v_token,''),'') is null then return jsonb_build_object('result','worker_token_missing','job_id',v_job_id); end if;
  select net.http_post(
    url:=v_cfg.worker_url,
    headers:=jsonb_build_object('Content-Type','application/json','X-CE-Worker-Token',v_token),
    body:=jsonb_build_object('source','realtime','job_id',v_job_id),
    timeout_milliseconds:=5000
  ) into v_request_id;
  return jsonb_build_object('result','dispatched','job_id',v_job_id,'request_id',v_request_id);
end;
$function$
$body$;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(fn::text,0));
  IF md5(pg_get_functiondef(fn)) <> 'b1681346e1e528c7494d33d147202450'
     OR NOT EXISTS (SELECT FROM pg_proc WHERE oid=fn AND pg_get_userbyid(proowner)='postgres'
       AND proacl::text='{postgres=X/postgres,service_role=X/postgres}') THEN
    RAISE EXCEPTION 'CE dispatch preimage or privileges changed';
  END IF;
  EXECUTE target_def;
  IF pg_get_functiondef(fn) IS DISTINCT FROM target_def OR NOT EXISTS (
    SELECT FROM pg_proc WHERE oid=fn AND pg_get_userbyid(proowner)='postgres'
      AND proacl::text='{postgres=X/postgres,service_role=X/postgres}') THEN
    RAISE EXCEPTION 'CE dispatch postcondition failed';
  END IF;
END $guard$;
COMMIT;
