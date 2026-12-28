import type { GroupResult } from "./GroupResult";

export interface GroupListItem extends GroupResult {
  votingProgress: "none" | "inProgress" | "complete";
}
