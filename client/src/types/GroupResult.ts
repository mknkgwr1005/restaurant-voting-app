import type { GroupRegistration, Member } from "./GroupRegister";

export interface GroupResult extends Omit<GroupRegistration, "members" | "message"> {
  groupId: number;
  hostUserId: number;
  members: Member[];
  message: string;
}
