import type { GroupCandidate } from "../types/GroupCandidate";
import type { GroupMember } from "../types/GroupMember";
import type { Groups } from "../types/Groups";
import type { Like } from "../types/Like";
import type { VoteStatus } from "../types/Setting";
import type { User } from "../types/User";
import type { Vote } from "../types/Vote";
import { placeholder, restaurants as restaurantFixtures } from "./restaurants";

export { restaurants } from "./restaurants";

// 受付中は参加者3が未投票、参加者2が投票済み。
export function createMockData(stage: VoteStatus = "open") {
  const restaurants = structuredClone(restaurantFixtures);
  const groupId = 1;
  const hostUser = 1;
  const candidates: GroupCandidate[] = restaurants.map((basicInfo, i) => ({
    id: 101 + i,
    restaurantId: basicInfo.id,
    groupId,
    basicInfo,
    url: `https://example.com/restaurants/${basicInfo.id}`,
    memo: ["個室でゆっくり話せます。", "駅近で集合しやすいです。", "予算を抑えたい人向け。"][i],
    addedByUserId: hostUser,
  }));

  const votes: Vote[] = [];
  if (stage !== "draft") {
    votes.push(
      { groupId, userId: 1, candidateId: 101 },
      { groupId, userId: 2, candidateId: 102 },
    );
  }
  if (stage === "closed" || stage === "decided") {
    votes.push({ groupId, userId: 3, candidateId: 101 });
  }

  const users: User[] = ["佐藤 美咲", "田中 悠", "鈴木 葵"].map((username, i) => ({
    id: i + 1,
    username,
    email: `user${i + 1}@example.com`,
    profileImg: placeholder(username[0], ["#925242", "#426471", "#775182"][i]),
    likes: [],
    voted: votes.filter((vote) => vote.userId === i + 1),
    belongsTo: [],
  }));
  const members: GroupMember[] = users.map(({ id }) => ({
    groupId, userId: id, role: id === hostUser ? "host" : "member",
    joinedAt: new Date("2026-12-20T10:00:00+09:00"),
  }));
  // 逆参照は浅いコピーに留め、JSONに変換できるようにする。
  const likes: Like[] = [{
    id: 1, userId: users[1].id, restaurantId: restaurants[0].id,
    user: { ...users[1] }, restaurant: restaurants[0],
  }];
  users[1].likes = likes;

  const base = {
    groupId, hostUser, members: users, restaurants,
    settings: {
      heldAt: new Date("2026-12-29T19:00:00+09:00"),
      expires: new Date("2026-12-25T18:00:00+09:00"),
      participant: users.length,
      budget: "4,000円前後",
      meetAt: "お店の入口",
      message: "忘年会で行きたいお店を1軒選んでください。",
      voteStatus: stage,
    },
  } satisfies Omit<Groups, "selectedCandidateId" | "decidedByUserId" | "decidedAt">;

  // Groupsでは決定情報が必須のため、未決定時はモック内だけでnullを許容する。
  const group = stage === "decided"
    ? ({
        ...base, selectedCandidateId: 101, decidedByUserId: hostUser,
        decidedAt: new Date("2026-12-25T18:30:00+09:00"),
      } satisfies Groups)
    : { ...base, selectedCandidateId: null, decidedByUserId: null, decidedAt: null };

  // 未決定のグループはUser.belongsToの型に収まらないため、所属確認にはmembersを使う。
  if (group.decidedAt !== null) {
    const snapshot = { ...group, members: users.map((user) => ({ ...user })) };
    for (const user of users) user.belongsTo = [snapshot];
  }
  return { group, members, users, restaurants, candidates, votes, likes };
}
