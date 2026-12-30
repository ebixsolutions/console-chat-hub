import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const migration=readFileSync('supabase/migrations/20261027110810_task1_feedback_config_staff_select_rls_20261027.sql','utf8');
const rollback=readFileSync('supabase/migrations/rollback/20261027110810_task1_feedback_config_staff_select_rls_20261027.rollback.sql','utf8');
const feedback=readFileSync('src/lib/api/feedback.service.ts','utf8');
test('Task1 security source: authenticated nonmembers and anon cannot read global feedback configuration',()=>{
 assert.match(migration,/ALTER POLICY feedback_automation_config_read ON public\.feedback_automation_config/);
 assert.match(migration,/CREATE POLICY task1_feedback_active_staff_select[\s\S]*AS RESTRICTIVE[\s\S]*FOR SELECT TO authenticated/);
 assert.match(migration,/REVOKE SELECT ON public\.feedback_automation_config FROM anon/);
 assert.equal((migration.match(/SELECT 1 FROM public\.company_membership cm/g)||[]).length,2);
 assert.equal((migration.match(/cm\.user_id = \(SELECT auth\.uid\(\)\)/g)||[]).length,2);
 assert.equal((migration.match(/cm\.is_active IS TRUE/g)||[]).length,2);
 for(const role of ['admin','supervisor','agent','qa'])assert.equal((migration.match(new RegExp("'"+role+"'::public.app_role",'g'))||[]).length,2,'role preserved '+role);
 assert.match(migration,/TASK1_PREIMAGE_ADMIN_WRITE_POLICY_DRIFT/);
 assert.match(migration,/TASK1_ASSERT_RESTRICTIVE_MEMBERSHIP_MISSING/);
 assert.doesNotMatch(migration,/(?:INSERT INTO|DELETE FROM|UPDATE public\.feedback_automation_config|TRUNCATE|DROP TABLE)/i);
 assert.doesNotMatch(migration,/\bce_feature_flags\b/);
});
test('Task1 security rollback preserves exact prior read/grants; no data deletion',()=>{
 assert.match(rollback,/DROP POLICY task1_feedback_active_staff_select ON public\.feedback_automation_config/);
 assert.match(rollback,/ALTER POLICY feedback_automation_config_read ON public\.feedback_automation_config[\s\S]*TO authenticated USING \(true\)/);
 assert.match(rollback,/GRANT SELECT ON public\.feedback_automation_config TO anon/);
 assert.match(rollback,/TASK1_ROLLBACK_RESTRICTIVE_PREIMAGE_DRIFT/);
 assert.doesNotMatch(rollback,/(?:INSERT INTO|DELETE FROM|UPDATE public\.feedback_automation_config|TRUNCATE|DROP TABLE)/i);
});
test('Task1 feedback scheduling: scoped resolution owns insertion; no authenticated global reads',()=>{
 const sql=readFileSync('supabase/migrations/20261230133100_r5_feedback.sql','utf8');
 assert.doesNotMatch(feedback,/feedback_automation_config/);
 assert.match(sql,/CREATE POLICY r5_hide_legacy .* AS RESTRICTIVE FOR ALL TO authenticated,anon USING\(false\) WITH CHECK\(false\)/);
 assert.match(sql,/m.user_id=auth.uid\(\) AND m.company_id=p_company AND m.is_active AND c.is_active AND ap.status='active'/);
 assert.match(sql,/WHERE m.user_id=p_actor_user_id AND m.company_id=p_company_id AND m.is_active AND co.is_active[\s\S]+?FOR SHARE OF m,co,ap;[\s\S]+?INSERT INTO public.feedback_request/);
 assert.match(sql,/FROM r5_feedback.settings s WHERE s.company_id=p_company_id AND s.is_active/);
 assert.match(feedback,/rpc\("r5_feedback_state"/);
 assert.doesNotMatch(feedback,/\.insert\(/);
});
