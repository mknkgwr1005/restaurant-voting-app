import type { GroupDetail, GroupEdit, GroupAction, Candidate } from "../types/GroupDetail";
import type { GroupListItem } from "../types/GroupList";
import apiClient from "../lib/apiClient";
import type { GroupResult } from "../types/GroupResult";
import type { GroupRegistration, Member } from "../types/GroupRegister";

export const groupApi = {
  async detail(groupId: number, signal: AbortSignal) {
    return (await apiClient.get<GroupDetail>("/group/membership", {
      params: { groupId, detail: true }, signal,
    })).data;
  },
  async candidates(groupId: number, after: number, signal: AbortSignal) {
    return (await apiClient.get<{ items: Candidate[]; next: number | null }>(
      "/group/membership/candidates", { params: { groupId, after: after || undefined }, signal },
    )).data;
  },
  async edit(groupId: number, fields: GroupEdit) {
    await apiClient.post("/group/membership/edit", { groupId, ...fields });
  },
  async action(groupId: number, change: GroupAction) {
    await apiClient.post("/group/membership/action", { groupId, ...change });
  },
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
