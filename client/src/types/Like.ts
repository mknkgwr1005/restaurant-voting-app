import type { Restaurant } from "./Restaurant";
import type { User } from "./User";

export interface Like {
  id: number;
  userId: number;
  restaurantId: number;
  user: User;
  restaurant: Restaurant;
}
