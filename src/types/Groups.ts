import type { Restaurant } from "./Restaurant";
import type { Setting } from "./Setting";
import type { User } from "./User";

export interface Groups {
  groupId: number;
  hostUser: number;
  settings: Setting;
  members: User[];
  restaurants: Restaurant[];
  selectedCandidateId: number;
  decidedByUserId: number;
  decidedAt: Date;
}
