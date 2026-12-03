-- 040: a salon applying to sell proves its work space and tools with a photo
-- or a short video (instead of the products photo). The private check bucket
-- now also takes MP4, WebM and MOV videos up to 25 MB. Like the photos, only
-- admins can open it, and it is deleted once the shop is approved or declined.
-- Run once after 039_salon_signup.sql. Safe to run again.

update storage.buckets
   set file_size_limit = 26214400,
       allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm', 'video/quicktime']
 where id = 'seller-checks';
