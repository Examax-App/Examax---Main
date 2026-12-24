-- AI-core item 2 (19 Dec 2026): a reply long enough to teach a topic in full. The reply's ceiling per plan goes from
-- 500 / 800 / 1000 to 1000 / 1500 / 1800 tokens; the monthly budgets stay. A session's context budget is derived from
-- these (messages × (message_tokens + reply_tokens)), so it follows by itself.
update private.plan_settings set reply_tokens = 1000 where plan = 'free';
update private.plan_settings set reply_tokens = 1500 where plan = 'pro';
update private.plan_settings set reply_tokens = 1800 where plan = 'max';
