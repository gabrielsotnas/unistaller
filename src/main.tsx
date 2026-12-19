import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { I18nProvider } from "./I18nProvider";
import { applyTheme, loadSettings } from "./settings";

// Aplica o tema salvo antes do primeiro desenho, para não piscar o tema errado.
applyTheme(loadSettings().theme);

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <I18nProvider>
      <App />
    </I18nProvider>
  </React.StrictMode>,
);
