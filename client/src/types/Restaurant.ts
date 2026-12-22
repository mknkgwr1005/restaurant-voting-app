import type { Address } from "./Address";
import type { Detail } from "./Detail";
import type { Genre } from "./Genre";
import type { Photo } from "./Photo";
import type { Review } from "./Review";

export interface Restaurant {
  id: number;
  name: string;
  address: Address;
  access: string;
  genre: Genre[];
  stars: number;
  Reviews: Review[];
  photos: Photo[];
  detail: Detail;
}
