import apiClient from "../lib/apiClient";
import type { GroupRegistration, Member } from "../types/GroupRegister";

export const groupApi = {
  async members(signal: AbortSignal) {
    return (await apiClient.get<Member[]>("/group/members", { signal })).data;
  },
  async register(group: GroupRegistration) {
    await apiClient.post("/group/register", group);
  },
};
