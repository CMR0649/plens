import { createContext, useContext, type PropsWithChildren } from "react";

interface AppContextValue {
  theme: "dark";
  stage: 1;
}

const AppContext = createContext<AppContextValue | null>(null);

/**
 * 全局 Provider。
 *
 * 阶段 1 只提供主题与阶段信息；后续的播放、选择、快捷键等上下文从这里接入。
 */
export function AppProviders({ children }: PropsWithChildren) {
  return (
    <AppContext.Provider value={{ theme: "dark", stage: 1 }}>
      {children}
    </AppContext.Provider>
  );
}

export function useAppContext(): AppContextValue {
  const context = useContext(AppContext);

  if (!context) {
    throw new Error("useAppContext 必须在 AppProviders 内使用");
  }

  return context;
}
