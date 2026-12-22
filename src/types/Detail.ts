import type { Facility } from "./Facility";
import type { Payment } from "./Payment";

export interface Detail {
  telephone: string;
  reservation: boolean;
  openingHours: string;
  budget: string;
  payment: Payment;
  facility: Facility;
}
