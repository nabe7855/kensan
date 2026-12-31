-- Meal photo recognition is logged as its own feature in the AI usage log.
alter table public.ai_usage drop constraint if exists ai_usage_feature_check;
alter table public.ai_usage add constraint ai_usage_feature_check
  check (feature in ('label', 'checkin', 'chat', 'peak', 'meal_photo'));
