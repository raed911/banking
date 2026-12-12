-- studio: phone videos (reels, screen recordings) are often over 50 MB. The project-wide storage limit is
-- raised to 500 MB alongside (Management API); the other buckets keep their own small limits.
update storage.buckets set file_size_limit = 524288000 where id = 'studio';
