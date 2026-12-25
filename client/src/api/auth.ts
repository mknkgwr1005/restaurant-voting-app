import { isAxiosError } from "axios";
import apiClient from "../lib/apiClient";
import type { User } from "../types/User";

export type AuthUser = Pick<User, "id" | "email">;

export const authApi = {
  async register(input: FormData) {
    await apiClient.post("/user/register", input);
  },

  async getMe() {
    try {
      const { data } = await apiClient.get<AuthUser>("/user/find");
      return data;
    } catch (error) {
      if (isAxiosError(error) && error.response?.status === 401) return null;
      throw error;
    }
  },

  async login(email: string, password: string) {
    await apiClient.post("/user/login", { email, password });
    const user = await authApi.getMe();
    if (!user) throw new Error("ログイン状態を確認できませんでした。");
    return user;
  },

  async logout() {
    await apiClient.post("/user/logout", {});
  },
};
