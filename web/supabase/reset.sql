-- =====================================================================
-- Auxílio Atleta (prototype) · reset
-- Empties every table (the staff account stays). `npm run db:reset` runs
-- this, empties the bucket through the Storage API and then re-seeds.
-- Run it before and after the pitch.
-- =====================================================================
truncate table
  public.email_log, public.request_events, public.request_documents,
  public.window_overrides, public.requests
  restart identity cascade;

alter sequence public.protocol_seq restart with 42;
