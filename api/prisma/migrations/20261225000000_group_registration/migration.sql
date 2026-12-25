BEGIN;
ALTER TABLE "Groups"
  ADD COLUMN "groupName" TEXT,
  ALTER COLUMN "selected_candidate_id" DROP NOT NULL,
  ALTER COLUMN "decided_by_user_id" DROP NOT NULL,
  ALTER COLUMN "decided_at" DROP NOT NULL;
UPDATE "Groups" SET "groupName" = 'グループ ' || "groupId";
ALTER TABLE "Groups" ALTER COLUMN "groupName" SET NOT NULL;

CREATE UNIQUE INDEX "GroupMember_group_id_user_id_key" ON "GroupMember"("group_id", "user_id");
DROP INDEX "GroupMember_group_id_key";
DROP INDEX "GroupMember_user_id_key";
ALTER TABLE "GroupMember" ADD CONSTRAINT "GroupMember_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
COMMIT;
