-- Email tracking: one row per email sent to one contact.
-- Run once in Supabase -> SQL Editor.
CREATE TABLE IF NOT EXISTS email_sends (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id text,
  recipient_email text NOT NULL,
  subject text,
  message_id text,
  sent_by_name text,
  sent_at timestamptz NOT NULL DEFAULT now(),
  opened_at timestamptz,
  open_count integer NOT NULL DEFAULT 0,
  clicked_at timestamptz,
  click_count integer NOT NULL DEFAULT 0,
  replied_at timestamptz,
  bounced_at timestamptz
);

CREATE INDEX IF NOT EXISTS email_sends_contact_idx ON email_sends (contact_id);
CREATE INDEX IF NOT EXISTS email_sends_recipient_idx ON email_sends (lower(recipient_email));
CREATE INDEX IF NOT EXISTS email_sends_sent_at_idx ON email_sends (sent_at DESC);
