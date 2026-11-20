import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "@/App.jsx";
import { AuthProvider } from "@/auth.jsx";
import { PlayerProvider } from "@/player.jsx";
import { applyTheme } from "@/theme.js";
import { reportError } from "@/components/ErrorBoundary.jsx";
import "@/index.css";

applyTheme(); // before the first render, so dark mode doesn't flash light
// Errors outside React's rendering (event handlers, promises) get reported too.
window.addEventListener("error", (event) => reportError(event.error || event.message));
window.addEventListener("unhandledrejection", (event) => reportError(event.reason));

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <PlayerProvider>
          <App />
        </PlayerProvider>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>
);
