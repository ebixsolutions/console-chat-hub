BEGIN;
CREATE FUNCTION public.r5_agent_directory() RETURNS TABLE(id uuid,display_name text,status text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $dir$
 WITH member AS (
 SELECT DISTINCT cm.company_id FROM public.company_membership cm
 JOIN public.company c ON c.id=cm.company_id AND c.is_active
 JOIN public.agent_profile me ON me.user_id=cm.user_id AND me.status='active'
 WHERE cm.user_id=auth.uid() AND cm.is_active AND cm.role::text IN ('agent','supervisor','admin')
 )
 SELECT DISTINCT p.id,p.display_name::text,p.status::text FROM member m
 JOIN public.company_membership other ON other.company_id=m.company_id AND other.is_active
 JOIN public.agent_profile p ON p.user_id=other.user_id AND p.status='active'
 WHERE (SELECT count(*) FROM member)=1 AND other.role::text IN ('agent','admin','supervisor')
 AND NOT EXISTS (SELECT 1 FROM public.company_membership x WHERE x.user_id IN (auth.uid(),other.user_id) AND x.is_active AND x.company_id<>m.company_id)
$dir$;
REVOKE ALL ON FUNCTION public.r5_agent_directory() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.r5_agent_directory() TO authenticated;
COMMIT;
