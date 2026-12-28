BEGIN;
CREATE UNIQUE INDEX "GroupCandidate_restaurant_id_group_id_key"
  ON "GroupCandidate" ("restaurant_id", "group_id");
DROP INDEX "GroupCandidate_restaurant_id_key";
DROP INDEX "GroupCandidate_group_id_key";
CREATE UNIQUE INDEX "Notification_group_id_actorId_recipientId_key"
  ON "Notification" ("group_id", "actorId", "recipientId");
DROP INDEX "Notification_group_id_key";
CREATE SEQUENCE "Notification_id_seq" AS INTEGER OWNED BY "Notification"."id";
ALTER TABLE "Notification" ALTER COLUMN "id" SET DEFAULT nextval('"Notification_id_seq"');
SELECT setval('"Notification_id_seq"', GREATEST(COALESCE(MAX(id), 0) + 1, 1), false)
  FROM "Notification";

-- Serialize vote writes with the host's close/reopen operation.
CREATE FUNCTION check_vote_window() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  current_group "Groups"%ROWTYPE;
BEGIN
  SELECT * INTO current_group FROM "Groups" WHERE "groupId" = NEW.group_id FOR SHARE;
  IF NOT FOUND OR current_group."voteStatus" <> 0
    OR current_group.expires <= (clock_timestamp() AT TIME ZONE 'UTC') THEN
    RAISE EXCEPTION 'Voting is closed' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER vote_window BEFORE INSERT OR UPDATE ON "Vote"
  FOR EACH ROW EXECUTE FUNCTION check_vote_window();
COMMIT;
