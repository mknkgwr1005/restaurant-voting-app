-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "User" (
    "id" SERIAL NOT NULL,
    "email" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "profileImg" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "Restaurant" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "access" TEXT NOT NULL,
    "stars" INTEGER NOT NULL,
    "telephone" TEXT NOT NULL,
    "reservation" BOOLEAN NOT NULL,
    "openingHours" TEXT NOT NULL,
    "budget" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "Address" (
    "id" INTEGER NOT NULL,
    "restaurant_id" INTEGER NOT NULL,
    "country" TEXT NOT NULL,
    "prefecture" TEXT NOT NULL,
    "municipality" TEXT NOT NULL,
    "streetNumber" TEXT NOT NULL,
    "buildingName" TEXT NOT NULL,
    "floor" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "Groups" (
    "groupId" SERIAL NOT NULL,
    "hostUserId" INTEGER NOT NULL,
    "selected_candidate_id" INTEGER NOT NULL,
    "decided_by_user_id" INTEGER NOT NULL,
    "decided_at" TIMESTAMP(3) NOT NULL,
    "heldAt" TIMESTAMP(3) NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,
    "participant" INTEGER NOT NULL,
    "budget" TEXT NOT NULL,
    "meetAt" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "voteStatus" INTEGER NOT NULL
);

-- CreateTable
CREATE TABLE "Like" (
    "id" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,
    "restaurantId" INTEGER NOT NULL
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" INTEGER NOT NULL,
    "group_id" INTEGER NOT NULL,
    "is_read" BOOLEAN NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL,
    "recipientId" INTEGER NOT NULL,
    "actorId" INTEGER NOT NULL
);

-- CreateTable
CREATE TABLE "Vote" (
    "group_id" INTEGER NOT NULL,
    "user_id" INTEGER NOT NULL,
    "candidate_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL
);

-- CreateTable
CREATE TABLE "GroupCandidate" (
    "id" SERIAL NOT NULL,
    "restaurant_id" INTEGER NOT NULL,
    "group_id" INTEGER NOT NULL,
    "url" TEXT NOT NULL,
    "memo" TEXT NOT NULL,
    "added_by_user_id" INTEGER NOT NULL
);

-- CreateTable
CREATE TABLE "GroupMember" (
    "group_id" INTEGER NOT NULL,
    "user_id" INTEGER NOT NULL,
    "role" TEXT NOT NULL,
    "joined_at" TIMESTAMP(3) NOT NULL
);

-- CreateTable
CREATE TABLE "Genre" (
    "genreId" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "RestaurantGenre" (
    "genre_id" INTEGER NOT NULL,
    "restaurant_id" INTEGER NOT NULL
);

-- CreateTable
CREATE TABLE "Review" (
    "id" INTEGER NOT NULL,
    "user_id" INTEGER NOT NULL,
    "restaurant_id" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL
);

-- CreateTable
CREATE TABLE "Photo" (
    "id" INTEGER NOT NULL,
    "url" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" INTEGER NOT NULL,
    "restaurant_id" INTEGER NOT NULL,
    "name" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "Facility" (
    "id" INTEGER NOT NULL,
    "restaurant_id" INTEGER NOT NULL,
    "name" TEXT NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "User_id_key" ON "User"("id");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Restaurant_id_key" ON "Restaurant"("id");

-- CreateIndex
CREATE UNIQUE INDEX "Address_restaurant_id_key" ON "Address"("restaurant_id");

-- CreateIndex
CREATE UNIQUE INDEX "Groups_groupId_key" ON "Groups"("groupId");

-- CreateIndex
CREATE UNIQUE INDEX "Like_userId_key" ON "Like"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Like_restaurantId_key" ON "Like"("restaurantId");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_group_id_key" ON "Notification"("group_id");

-- CreateIndex
CREATE UNIQUE INDEX "Vote_user_id_group_id_key" ON "Vote"("user_id", "group_id");

-- CreateIndex
CREATE UNIQUE INDEX "GroupCandidate_id_key" ON "GroupCandidate"("id");

-- CreateIndex
CREATE UNIQUE INDEX "GroupCandidate_restaurant_id_key" ON "GroupCandidate"("restaurant_id");

-- CreateIndex
CREATE UNIQUE INDEX "GroupCandidate_group_id_key" ON "GroupCandidate"("group_id");

-- CreateIndex
CREATE UNIQUE INDEX "GroupMember_group_id_key" ON "GroupMember"("group_id");

-- CreateIndex
CREATE UNIQUE INDEX "GroupMember_user_id_key" ON "GroupMember"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "Genre_genreId_key" ON "Genre"("genreId");

-- CreateIndex
CREATE UNIQUE INDEX "RestaurantGenre_genre_id_restaurant_id_key" ON "RestaurantGenre"("genre_id", "restaurant_id");

-- CreateIndex
CREATE UNIQUE INDEX "Review_id_key" ON "Review"("id");

-- CreateIndex
CREATE UNIQUE INDEX "Photo_id_key" ON "Photo"("id");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_id_key" ON "Payment"("id");

-- CreateIndex
CREATE UNIQUE INDEX "Facility_id_key" ON "Facility"("id");

-- AddForeignKey
ALTER TABLE "Address" ADD CONSTRAINT "Address_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "Restaurant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Groups" ADD CONSTRAINT "Groups_hostUserId_fkey" FOREIGN KEY ("hostUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Like" ADD CONSTRAINT "Like_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vote" ADD CONSTRAINT "Vote_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupCandidate" ADD CONSTRAINT "GroupCandidate_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "Groups"("groupId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupMember" ADD CONSTRAINT "GroupMember_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "Groups"("groupId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RestaurantGenre" ADD CONSTRAINT "RestaurantGenre_genre_id_fkey" FOREIGN KEY ("genre_id") REFERENCES "Genre"("genreId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RestaurantGenre" ADD CONSTRAINT "RestaurantGenre_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "Restaurant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Review" ADD CONSTRAINT "Review_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Review" ADD CONSTRAINT "Review_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "Restaurant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Photo" ADD CONSTRAINT "Photo_id_fkey" FOREIGN KEY ("id") REFERENCES "Restaurant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "Restaurant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Facility" ADD CONSTRAINT "Facility_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "Restaurant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

