export type VoteStatus = "draft" | "open" | "closed" | "decided";

export interface Setting {
  heldAt: Date;
  expires: Date;
  participant: number;
  budget: string;
  meetAt: string;
  message: string;
  voteStatus: VoteStatus;
}
