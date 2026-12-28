import type { GroupListItem } from "../types/GroupList";
import apiClient from "../lib/apiClient";
import type { GroupResult } from "../types/GroupResult";
import type { GroupRegistration, Member } from "../types/GroupRegister";

export const groupApi = {
  async list(userId: number, signal: AbortSignal) {
    return (await apiClient.get<GroupListItem[]>("/user/find/membership", {
      params: { userId }, signal,
    })).data;
  },
  async members(signal: AbortSignal) {
    return (await apiClient.get<Member[]>("/group/members", { signal })).data;
  },
  async register(group: GroupRegistration) {
    return (await apiClient.post<GroupResult>("/group/register", group)).data;
  },
  async membership(groupId: number, signal: AbortSignal) {
    return (await apiClient.get<GroupResult>("/group/membership", {
      params: { groupId }, signal,
    })).data;
  },
};
