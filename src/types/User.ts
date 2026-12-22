import type { Groups } from "./Groups";
import type { Like } from "./Like";
import type { Vote } from "./Vote";

export interface User {
  id: number;
  username: string;
  email: string;
  profileImg: string;
  likes: Like[];
  voted: Vote[];
  belongsTo: Groups[];
}
