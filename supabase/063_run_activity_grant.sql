-- 063: let a runner save what a run was (run, walk or cycle). Applied 10 December 2026.
--
-- 062 added runs.activity, and the recorder has sent it with every run since. But a
-- signed-in person may only insert the columns of public.runs that are named one by one
-- (030 and 054), and activity was never named. So every Finish was refused with
-- "permission denied for table runs" (42501) and the run stayed on the phone.
--
-- Insert only, on purpose: what a run was cannot be changed afterwards, so a walk cannot
-- be relabelled a run to earn rewards.

grant insert (activity) on public.runs to authenticated;
