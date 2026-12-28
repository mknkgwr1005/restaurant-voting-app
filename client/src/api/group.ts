import type { GroupDetail, GroupEdit, GroupAction, Candidate } from "../types/GroupDetail";
import type { GroupListItem } from "../types/GroupList";
import apiClient from "../lib/apiClient";
import type { GroupResult } from "../types/GroupResult";
import type { GroupRegistration, Member } from "../types/GroupRegister";

export const groupApi = {
  async detail(groupId: number, signal: AbortSignal) {
    return (await apiClient.get<GroupDetail>(`/groups/${groupId}`, {
      signal,
    })).data;
  },
  async candidates(groupId: number, after: number, signal: AbortSignal) {
    return (await apiClient.get<{ items: Candidate[]; next: number | null }>(
      `/groups/${groupId}/restaurants`, { params: { limit: 10, after: after || undefined }, signal },
    )).data;
  },
  async edit(groupId: number, fields: GroupEdit) {
    await apiClient.patch(`/groups/${groupId}`, fields);
  },
  async action(groupId: number, change: GroupAction) {
    if (change.action === "add") {
      await apiClient.post(`/groups/${groupId}/members`, { memberId: change.memberId });
    } else if (change.action === "notify") {
      await apiClient.post("/group/membership/action", { groupId, ...change });
    } else {
      await apiClient.patch(`/groups/${groupId}/voting`, change);
    }
  },
  async list(keyword: string, signal: AbortSignal) {
    return (await apiClient.get<GroupListItem[]>("/groups", {
      params: { keyword: keyword || undefined }, signal,
    })).data;
  },
  async members(signal: AbortSignal) {
    return (await apiClient.get<Member[]>("/group/members", { signal })).data;
  },
  async register(group: GroupRegistration) {
    return (await apiClient.post<GroupResult>("/groups", group)).data;
  },
};
