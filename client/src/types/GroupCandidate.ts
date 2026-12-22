import type { Restaurant } from "./Restaurant";

export interface GroupCandidate {
  id: number;
  restaurantId: number;
  groupId: number;
  basicInfo: Restaurant;
  url: string;
  memo: string;
  addedByUserId: number;
}
