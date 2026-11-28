import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./app/App";
import { AppProviders } from "./app/AppProviders";
import { useProjectStore } from "./state/projectStore";
import { useUiStore } from "./state/uiStore";
import "./theme/tokens.css";
import "./app/global.css";

if (import.meta.env.DEV) {
  Object.assign(window, {
    __PITCHLENS_DEV__: { useProjectStore, useUiStore },
  });
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <AppProviders>
      <App />
    </AppProviders>
  </React.StrictMode>,
);
