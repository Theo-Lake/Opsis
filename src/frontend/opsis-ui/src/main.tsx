import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource/poppins/400.css";
import "@fontsource/poppins/500.css";
import "@fontsource/poppins/600.css";
import "@fontsource/poppins/700.css";
import App from "./App";
import "./i18n";
import "./hidden.css";

// Toast host window loads the same app with ?toasts=1. It must be fully transparent so only
// the notification cards paint - index.html gives every window a solid gradient, so strip it
// here BEFORE React renders (no flash of the dark box).
if (new URLSearchParams(location.search).has("toasts")) {
  for (const el of [document.documentElement, document.body, document.getElementById("root")]) {
    if (el) (el as HTMLElement).style.background = "transparent";
  }
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
