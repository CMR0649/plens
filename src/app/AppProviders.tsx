import { createContext, useContext, type PropsWithChildren } from "react";
import { I18nProvider } from "react-aria-components";

interface AppContextValue {
  theme: "dark";
}

const AppContext = createContext<AppContextValue | null>(null);

/**
 * 全局 Provider。
 *
 * 阶段 1 只提供主题信息；后续的播放、选择、快捷键等上下文从这里接入。
 */
export function AppProviders({ children }: PropsWithChildren) {
  return (
    <AppContext.Provider value={{ theme: "dark" }}>
      <I18nProvider locale="zh-CN">{children}</I18nProvider>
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
