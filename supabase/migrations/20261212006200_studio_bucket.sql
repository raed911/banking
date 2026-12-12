-- ───────── studio: private bucket for VAYRO's own social-media work (platform admin only) ─────────
-- in/  = what the admin uploads (competitor reels, voice-overs, footage); out/ = finished edits for approval.
-- No storage.objects policy on purpose: browsers never list or read it directly. The admin page signs
-- every upload and every read on the server (service role) after requirePlatformAdmin.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('studio', 'studio', false, 52428800, array['video/*', 'audio/*', 'image/*'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
