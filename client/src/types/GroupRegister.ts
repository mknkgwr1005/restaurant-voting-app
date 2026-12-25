import type { User } from "./User";

export type Member = Pick<User, "id" | "username">;

export interface GroupRegistration {
  groupName: string;
  hostUserId: number;
  members: number[];
  heldAt: string;
  expires: string;
  budget: number;
  meetAt: string;
  message?: string;
}
