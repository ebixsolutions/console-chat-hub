-- Offline only. Replace in place, preserve service-only ACLs, stop on source drift.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $guard$
BEGIN
  IF (SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') FROM pg_proc
      WHERE oid='public.tenant_find_auth_user_by_email(uuid,uuid,text)'::regprocedure) IS DISTINCT FROM '698b0643b3915cbd705062334e55562259fbb12799642cef22ba510147250da7'
    OR has_function_privilege('authenticated','public.tenant_find_auth_user_by_email(uuid,uuid,text)','EXECUTE')
    OR has_function_privilege('anon','public.tenant_find_auth_user_by_email(uuid,uuid,text)','EXECUTE')
    OR NOT has_function_privilege('service_role','public.tenant_find_auth_user_by_email(uuid,uuid,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Unexpected function revision or ACL';
  END IF;
  IF (SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') FROM pg_proc
      WHERE oid='public.tenant_safe_add_agent(uuid,uuid,uuid,public.app_role,text)'::regprocedure) IS DISTINCT FROM '06a0b77c4002e4e50e7f843be162ead0b2b7d1dd2b8ed023f3ffba3be2e692cb'
    OR has_function_privilege('authenticated','public.tenant_safe_add_agent(uuid,uuid,uuid,public.app_role,text)','EXECUTE')
    OR has_function_privilege('anon','public.tenant_safe_add_agent(uuid,uuid,uuid,public.app_role,text)','EXECUTE')
    OR NOT has_function_privilege('service_role','public.tenant_safe_add_agent(uuid,uuid,uuid,public.app_role,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Unexpected function revision or ACL';
  END IF;
END;
$guard$;

CREATE OR REPLACE FUNCTION public.tenant_find_auth_user_by_email(
  p_caller_id uuid,
  p_company_id uuid,
  p_email text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_caller_role public.app_role;
  v_user record;
  v_profile record;
  v_membership record;
BEGIN
  SELECT cm.role
    INTO v_caller_role
  FROM public.company_membership cm
  JOIN public.company c
    ON c.id = cm.company_id
   AND c.is_active = true
  JOIN public.agent_profile ap
    ON ap.user_id = p_caller_id
   AND ap.status = 'active'
  WHERE cm.user_id = p_caller_id
    AND cm.company_id = p_company_id
    AND cm.is_active = true
  ORDER BY CASE cm.role
    WHEN 'admin'::public.app_role THEN 1
    WHEN 'supervisor'::public.app_role THEN 2
    ELSE 9
  END
  LIMIT 1;

  IF v_caller_role IS NULL
     OR v_caller_role NOT IN ('admin'::public.app_role, 'supervisor'::public.app_role) THEN
    RETURN jsonb_build_object(
      'found', false,
      'error_code', 'caller_not_authorized',
      'error_message', 'Not authorized'
    );
  END IF;

  IF p_email IS NULL OR btrim(p_email) = '' OR char_length(p_email) > 320 THEN
    RETURN jsonb_build_object(
      'found', false,
      'error_code', 'invalid_email',
      'error_message', 'Email is required'
    );
  END IF;

  SELECT u.id, u.email, u.raw_user_meta_data
    INTO v_user
  FROM auth.users u
  WHERE lower(u.email) = lower(btrim(p_email))
    AND EXISTS (SELECT 1 FROM public.company_membership owned
      WHERE owned.user_id=u.id AND owned.company_id=p_company_id)
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'found', false,
      'error_code', 'user_not_found',
      'error_message', 'No user found'
    );
  END IF;

  SELECT ap.id, ap.display_name, ap.status
    INTO v_profile
  FROM public.agent_profile ap
  WHERE ap.user_id = v_user.id
  LIMIT 1;

  SELECT cm.company_id, cm.role, cm.is_active
    INTO v_membership
  FROM public.company_membership cm
  WHERE cm.user_id = v_user.id AND cm.company_id=p_company_id
  ORDER BY cm.is_active DESC, cm.created_at DESC
  LIMIT 1;

  IF v_membership.company_id IS NOT NULL
     AND v_membership.company_id IS DISTINCT FROM p_company_id
     AND v_membership.is_active = true THEN
    -- Do not disclose the other company ID or role.
    RETURN jsonb_build_object(
      'found', false,
      'error_code', 'user_not_found',
      'error_message', 'No user found'
    );
  END IF;

  RETURN jsonb_build_object(
    'found', true,
    'user_id', v_user.id,
    'email', v_user.email,
    'display_name', coalesce(
      v_profile.display_name,
      v_user.raw_user_meta_data->>'display_name',
      v_user.raw_user_meta_data->>'full_name',
      split_part(v_user.email, '@', 1)
    ),
    'has_profile', (v_profile.id IS NOT NULL),
    'profile_id', v_profile.id,
    'profile_status', v_profile.status,
    'company_membership_active',
      (v_membership.company_id = p_company_id AND v_membership.is_active = true),
    'current_app_role',
      CASE WHEN v_membership.company_id = p_company_id THEN v_membership.role ELSE NULL END
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.tenant_safe_add_agent(
  p_caller_id uuid,
  p_company_id uuid,
  p_target_user_id uuid,
  p_app_role public.app_role,
  p_display_name text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_caller_role public.app_role;
  v_caller_profile uuid;
  v_target record;
  v_existing_profile record;
  v_existing_global_role public.app_role;
  v_existing_memberships int;
  v_profile_id uuid;
  v_profile_role text;
  v_display_name text;
BEGIN
  IF p_app_role IS NULL OR p_app_role::text NOT IN ('admin','supervisor','agent') THEN
    RETURN jsonb_build_object('success',false,'error_code','invalid_role','error_message','Invalid teammate role');
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_company_id::text,8439210001));

  SELECT cm.role, ap.id
    INTO v_caller_role, v_caller_profile
  FROM public.company_membership cm
  JOIN public.company c
    ON c.id = cm.company_id
   AND c.is_active = true
  JOIN public.agent_profile ap
    ON ap.user_id = p_caller_id
   AND ap.status = 'active'
  WHERE cm.user_id = p_caller_id
    AND cm.company_id = p_company_id
    AND cm.is_active = true
  ORDER BY CASE cm.role
    WHEN 'admin'::public.app_role THEN 1
    WHEN 'supervisor'::public.app_role THEN 2
    ELSE 9
  END
  LIMIT 1;

  IF v_caller_role IS NULL
     OR v_caller_role NOT IN ('admin'::public.app_role, 'supervisor'::public.app_role) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error_code', 'caller_not_authorized',
      'error_message', 'Only company admin or supervisor'
    );
  END IF;

  IF v_caller_profile IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error_code', 'caller_profile_not_found',
      'error_message', 'No active caller profile'
    );
  END IF;

  IF v_caller_role = 'supervisor'::public.app_role
     AND p_app_role <> 'agent'::public.app_role THEN
    RETURN jsonb_build_object(
      'success', false,
      'error_code', 'insufficient_privilege',
      'error_message', 'Supervisor can only add agents'
    );
  END IF;

  SELECT u.id, u.email, u.raw_user_meta_data
    INTO v_target
  FROM auth.users u
  WHERE u.id = p_target_user_id
    AND EXISTS (SELECT 1 FROM public.company_membership owned
      WHERE owned.user_id=u.id AND owned.company_id=p_company_id);

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'error_code', 'target_user_not_found',
      'error_message', 'User not found'
    );
  END IF;

  SELECT ap.id, ap.status
    INTO v_existing_profile
  FROM public.agent_profile ap
  WHERE ap.user_id = p_target_user_id
  LIMIT 1;

  IF v_existing_profile.id IS NOT NULL THEN
    IF v_existing_profile.status = 'active' THEN
      RETURN jsonb_build_object(
        'success', false,
        'error_code', 'already_active',
        'error_message', 'Agent profile already active'
      );
    END IF;
    RETURN jsonb_build_object(
      'success', false,
      'error_code', 'inactive_profile_exists',
      'error_message', 'Use reactivate',
      'profile_id', v_existing_profile.id
    );
  END IF;

  SELECT ur.role
    INTO v_existing_global_role
  FROM public.user_roles ur
  WHERE ur.user_id = p_target_user_id;

  IF v_existing_global_role IS NOT NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error_code', 'already_has_role',
      'error_message', 'User already has a production role'
    );
  END IF;

  SELECT count(*)
    INTO v_existing_memberships
  FROM public.company_membership cm
  WHERE cm.user_id = p_target_user_id
    AND cm.is_active = true;

  IF v_existing_memberships > 0 THEN
    RETURN jsonb_build_object(
      'success', false,
      'error_code', 'target_company_conflict',
      'error_message', 'User is already active in another company'
    );
  END IF;

  IF (SELECT count(*) FROM public.company_membership
      WHERE user_id=p_target_user_id AND company_id=p_company_id AND is_active=false) <> 1
     OR EXISTS (SELECT 1 FROM public.company_membership
       WHERE user_id=p_target_user_id AND company_id<>p_company_id) THEN
    RETURN jsonb_build_object('success',false,'error_code','membership_conflict',
      'error_message','Target requires one unambiguous company membership');
  END IF;

  v_profile_role := p_app_role::text;
  v_display_name := CASE
    WHEN p_display_name IS NOT NULL AND btrim(p_display_name) <> ''
      THEN left(btrim(p_display_name), 100)
    WHEN v_target.raw_user_meta_data->>'display_name' IS NOT NULL
      THEN left(v_target.raw_user_meta_data->>'display_name', 100)
    WHEN v_target.raw_user_meta_data->>'full_name' IS NOT NULL
      THEN left(v_target.raw_user_meta_data->>'full_name', 100)
    ELSE left(split_part(v_target.email, '@', 1), 100)
  END;

  INSERT INTO public.agent_profile (
    user_id, display_name, email, role, status
  )
  VALUES (
    p_target_user_id,
    v_display_name,
    v_target.email,
    v_profile_role,
    'active'
  )
  RETURNING id INTO v_profile_id;

  INSERT INTO public.user_roles(user_id, role)
  VALUES (p_target_user_id, p_app_role);

  UPDATE public.company_membership SET role=p_app_role,is_active=true
  WHERE company_id=p_company_id AND user_id=p_target_user_id AND is_active=false;
  IF NOT FOUND THEN RAISE EXCEPTION 'tenant_add_missing_owned_membership'; END IF;

  INSERT INTO public.audit_log(
    actor_id, actor_type, action, resource_type, resource_id, diff
  )
  VALUES (
    v_caller_profile,
    'agent',
    'add_agent',
    'agent_profile',
    v_profile_id,
    jsonb_build_object(
      'company_id', p_company_id,
      'caller_company_role', v_caller_role,
      'target_user_id', p_target_user_id,
      'app_role', p_app_role,
      'display_name', v_display_name
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'profile_id', v_profile_id,
    'app_role', p_app_role,
    'profile_role', v_profile_role,
    'email', v_target.email,
    'display_name', v_display_name,
    'company_id', p_company_id
  );
END;
$function$;
COMMIT;
