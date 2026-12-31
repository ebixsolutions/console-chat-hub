BEGIN;
DO $pre$
BEGIN
 IF EXISTS (SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='recall_message_tx')
 THEN RAISE EXCEPTION 'recall preimage mismatch'; END IF;
END $pre$;
CREATE FUNCTION public.recall_message_tx(
  p_message_id uuid,
  p_company_id uuid,
  p_actor_user_id uuid,
  p_actor_agent_id uuid,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_msg record;
  v_conv record;
  v_role public.app_role;
  v_owner_id uuid;
  v_now timestamptz := now();
  v_meta jsonb;
BEGIN
  PERFORM 1
  FROM public.agent_profile ap
  WHERE ap.id = p_actor_agent_id
    AND ap.user_id = p_actor_user_id
    AND ap.status = 'active' FOR SHARE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('result', 'actor_not_found');
  END IF;

  SELECT cm.role
    INTO v_role
  FROM public.company_membership cm
  JOIN public.company c
    ON c.id = cm.company_id
   AND c.is_active = true
  WHERE cm.user_id = p_actor_user_id
    AND cm.company_id = p_company_id
    AND cm.is_active = true
  ORDER BY CASE cm.role
    WHEN 'admin'::public.app_role THEN 1
    WHEN 'supervisor'::public.app_role THEN 2
    WHEN 'agent'::public.app_role THEN 3
    WHEN 'qa'::public.app_role THEN 4
    ELSE 9
  END
  LIMIT 1 FOR SHARE OF cm,c;

  IF NOT FOUND OR v_role IS NULL OR v_role::text NOT IN ('admin','supervisor','agent') THEN
    RETURN jsonb_build_object('result', 'tenant_forbidden');
  END IF;

  SELECT c.id, c.company_id, c.assigned_agent_id INTO v_conv
  FROM public.conversations c JOIN public.messages m ON m.conversation_id=c.id
  WHERE m.id=p_message_id AND c.company_id=p_company_id FOR SHARE OF c;
  IF NOT FOUND THEN RETURN jsonb_build_object('result','not_found'); END IF;
  SELECT id,role,metadata,conversation_id,is_recalled,sender_id INTO v_msg
  FROM public.messages WHERE id=p_message_id AND conversation_id=v_conv.id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('result','not_found'); END IF;

  IF v_msg.role = 'visitor' THEN
    IF v_role IS DISTINCT FROM 'admin'::public.app_role THEN
      RETURN jsonb_build_object('result', 'visitor_admin_required');
    END IF;
  ELSIF v_msg.role = 'agent' THEN
    BEGIN
      v_owner_id := COALESCE(v_msg.sender_id, NULLIF(v_msg.metadata->>'agent_id', '')::uuid);
    EXCEPTION WHEN invalid_text_representation THEN
      v_owner_id := NULL;
    END;

    IF v_owner_id IS DISTINCT FROM p_actor_agent_id
       AND v_role NOT IN ('admin'::public.app_role, 'supervisor'::public.app_role) THEN
      RETURN jsonb_build_object('result', 'not_message_owner');
    END IF;
  ELSIF v_msg.role = 'assistant' THEN
    IF v_role='agent' AND v_conv.assigned_agent_id IS DISTINCT FROM p_actor_agent_id THEN
      RETURN jsonb_build_object('result','not_message_owner');
    END IF;
  ELSE
    RETURN jsonb_build_object('result', 'unsupported_role');
  END IF;

  IF v_msg.is_recalled THEN RETURN jsonb_build_object('result','already_recalled'); END IF;
  v_meta := COALESCE(v_msg.metadata, '{}'::jsonb)
    || jsonb_build_object(
      'recalled_by', p_actor_agent_id,
      'recalled_at', v_now,
      'recall_reason', p_reason,
      'original_content_preserved', true
    );

  UPDATE public.messages
  SET is_recalled = true,
      status = 'recalled',
      metadata = v_meta,
      updated_at = v_now
  WHERE id = p_message_id
    AND conversation_id = v_msg.conversation_id;

  INSERT INTO public.audit_log (
    actor_id,
    actor_type,
    action,
    resource_type,
    resource_id,
    diff
  )
  VALUES (
    p_actor_agent_id,
    'agent',
    'recall_message',
    'messages',
    p_message_id,
    jsonb_build_object(
      'company_id', p_company_id,
      'conversation_id', v_msg.conversation_id,
      'role', v_msg.role,
      'reason', p_reason
    )
  );

  RETURN jsonb_build_object('result', 'success');
END;
$function$;

ALTER FUNCTION public.recall_message_tx OWNER TO postgres;
REVOKE ALL ON FUNCTION public.recall_message_tx FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.recall_message_tx TO service_role;
COMMIT;
