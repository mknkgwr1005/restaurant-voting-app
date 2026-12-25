import { createContext, useContext, useState, type ReactNode } from "react";
import type { GroupResult } from "../types/GroupResult";
import { useAuth } from "./auth";

type GroupState = {
  group: GroupResult | null;
  setGroup: (group: GroupResult | null) => void;
};

const GroupContext = createContext<GroupState | null>(null);

export function useGroup() {
  const context = useContext(GroupContext);
  if (!context) throw new Error("useGroup は GroupProvider 内で使用してください");
  return context;
}

function GroupSession({ children }: { children: ReactNode }) {
  const [group, setGroup] = useState<GroupResult | null>(null);
  return (
    <GroupContext.Provider value={{ group, setGroup }}>
      {children}
    </GroupContext.Provider>
  );
}

export function GroupProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  // ログアウトやアカウントの切り替えで前のユーザーの情報を破棄する。
  return <GroupSession key={user?.id ?? "guest"}>{children}</GroupSession>;
}
