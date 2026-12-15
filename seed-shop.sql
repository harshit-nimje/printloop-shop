-- 7.2.0 — the one row a brand-new database cannot do without.
--
-- A login code is only ever emailed to an address the database already knows (src/routes/public.js, /api/otp): an
-- unknown address gets `{ok:true}` and no mail, which is what stops the college domain being used to burn the mail
-- sender's quota. That rule is right for a live class and it makes a fresh test deployment impossible to enter —
-- the roster is empty, so nobody is known, so nobody can sign in.
--
-- Put the addresses you are testing with here, once, before the first sign-in. Edit the two lines, then:
--
--   npx wrangler d1 execute printloop-shop --remote --file seed-shop.sql
--
-- Nothing else needs seeding: the first sign-in creates the user, and finishing the profile creates the class.
INSERT OR IGNORE INTO roster(email, gid, batch) VALUES
  ('harshitnimje08@student.sfit.ac.in', NULL, NULL),
  ('friend@student.sfit.ac.in', NULL, NULL);
