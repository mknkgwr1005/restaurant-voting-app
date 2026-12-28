import type { GroupListItem } from "./GroupList";
import type { Member } from "./GroupRegister";

export interface GroupDetail extends GroupListItem {
  members: (Member & { hasVoted: boolean })[];
  voteStatus: 0 | 1 | 2;
  reminder: boolean;
}

export type GroupEdit = Partial<Pick<GroupDetail, "heldAt" | "expires" | "meetAt" | "budget" | "message">>;
export type GroupAction =
  | { action: "close" }
  | { action: "reopen"; expires?: string }
  | { action: "add" | "notify"; memberId: number };

export interface Candidate {
  id: number;
  url: string;
  memo: string;
  restaurant: {
    name: string;
    access: string;
    budget: string;
    stars: number;
    photos: { url: string }[];
    genre: { genre: { name: string } }[];
  } | null;
}
