BEGIN;
DO $pre$
BEGIN
 IF EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname IN ('complete_evaluation_v2_guarded','ce_stop_invalidated_job_v1'))
 OR md5(pg_get_functiondef('public.complete_evaluation_v2(uuid,jsonb,jsonb,text,jsonb,jsonb)'::regprocedure)) IS DISTINCT FROM '1c1c4d0cb035055d36924048866c4ba6'
 THEN RAISE EXCEPTION 'CE guard preimage mismatch'; END IF;
END $pre$;

-- Same parent lock as c3_commit_conversation_memory_tx, including the no-row case.
CREATE FUNCTION public.complete_evaluation_v2_guarded(
 p_attempt_id uuid,p_scores jsonb,p_details jsonb,p_bundle_hash text,p_snapshot jsonb,p_derived jsonb,
 p_conversation uuid,p_company uuid,p_revision bigint
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $body$
DECLARE
 r public.conversation_commerce_state;
 v_revision bigint;
 b jsonb := p_snapshot #> '{grounding_evidence,b3_conversion_reality}';
 stale CONSTANT jsonb := '{"result":"evaluation_stale"}';
BEGIN
 PERFORM 1 FROM public.conversations WHERE id=p_conversation FOR SHARE;
 IF NOT FOUND OR p_company IS NULL OR public.pr7_ce_canonical_company(p_conversation) IS DISTINCT FROM p_company THEN RETURN stale; END IF;
 SELECT * INTO r FROM public.conversation_commerce_state WHERE conversation_id=p_conversation FOR SHARE;
 IF FOUND THEN
   IF r.company_id IS DISTINCT FROM p_company OR b->>'company_id' IS DISTINCT FROM p_company::text
      OR r.revision::text IS DISTINCT FROM b->>'revision' OR r.source_message_id::text IS DISTINCT FROM b->>'source_message_id'
      OR r.state_hash IS DISTINCT FROM b->>'state_hash' OR p_snapshot#>>'{grounding_evidence,commerce_applicability}' IS DISTINCT FROM 'applicable'
   THEN RETURN stale; END IF;
 ELSIF b IS DISTINCT FROM 'null'::jsonb OR p_snapshot#>>'{grounding_evidence,commerce_applicability}' IS DISTINCT FROM 'not_applicable_no_data'
 THEN RETURN stale;
 END IF;
 SELECT revision INTO v_revision FROM public.ce_evaluation_state WHERE conversation_id=p_conversation AND company_id=p_company FOR SHARE;
 IF v_revision IS DISTINCT FROM p_revision OR (NOT FOUND AND EXISTS(SELECT FROM public.ce_evaluation_state WHERE conversation_id=p_conversation)) THEN RETURN stale; END IF;
 PERFORM 1 FROM public.conversation_evaluation_attempt WHERE id=p_attempt_id AND conversation_id=p_conversation AND company_id=p_company AND bundle_hash=p_bundle_hash FOR UPDATE;
 IF NOT FOUND THEN RETURN stale; END IF;
 RETURN public.complete_evaluation_v2(p_attempt_id,p_scores,p_details,p_bundle_hash,p_snapshot,p_derived);
END $body$;

CREATE FUNCTION public.ce_stop_invalidated_job_v1(p_job uuid,p_attempt uuid,p_company uuid,p_conversation uuid,
 p_generation integer,p_revision bigint,p_hash text,p_bundle text,p_error text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $body$
DECLARE denied CONSTANT jsonb := '{"result":"not_owned"}';
BEGIN
 PERFORM 1 FROM public.ce_evaluation_job WHERE id=p_job AND status='running'
  AND company_id=p_company AND conversation_id=p_conversation AND attempts=p_generation
  AND expected_revision=p_revision AND snapshot_hash=p_hash FOR UPDATE;
 IF NOT FOUND THEN RETURN denied; END IF;
 UPDATE public.conversation_evaluation_attempt SET status='failed',error_message=left(p_error,120),updated_at=now()
 WHERE id=p_attempt AND status='running' AND initiated_by_kind='automation' AND bundle_hash=p_bundle
 AND company_id=p_company AND conversation_id=p_conversation;
 IF NOT FOUND THEN RETURN denied; END IF;
 UPDATE public.ce_evaluation_job SET status='failed',lease_owner=NULL,lease_expires_at=NULL,finished_at=now(),error_code=left(p_error,120),updated_at=now() WHERE id=p_job;
 UPDATE public.ce_evaluation_state SET state='failed',last_error_code=left(p_error,120),queued_at=NULL,evaluating_started_at=NULL,updated_at=now()
 WHERE conversation_id=p_conversation AND company_id=p_company AND revision=p_revision;
 RETURN '{"result":"failed"}'::jsonb;
END $body$;
ALTER FUNCTION public.complete_evaluation_v2_guarded OWNER TO postgres;
REVOKE ALL ON FUNCTION public.complete_evaluation_v2_guarded FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.complete_evaluation_v2_guarded TO service_role;
ALTER FUNCTION public.ce_stop_invalidated_job_v1 OWNER TO postgres;
REVOKE ALL ON FUNCTION public.ce_stop_invalidated_job_v1 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ce_stop_invalidated_job_v1 TO service_role;
COMMIT;
