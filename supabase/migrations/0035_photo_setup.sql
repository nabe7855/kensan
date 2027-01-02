-- How a posing photo was taken (place, light, phone height, distance), shown before the next one
-- so that photos can be compared like for like.
alter table public.pose_photos add column if not exists setup text;
alter table public.pose_photos drop constraint if exists pose_photos_setup_check;
alter table public.pose_photos add constraint pose_photos_setup_check
  check (char_length(setup) <= 200);
