import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { HashRouter } from "react-router-dom";
import "./index.css";
import App from "./App";

// A deployment can replace a lazy chunk while a tab still runs the previous bundle.
window.addEventListener("vite:preloadError", event => {
  const key = "nearearth-last-chunk-reload";
  const now = Date.now();
  try {
    const last = Number(sessionStorage.getItem(key) ?? 0);
    if (now - last < 60000) return;
    sessionStorage.setItem(key, String(now));
  } catch {
    return;
  }
  event.preventDefault();
  window.location.reload();
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <HashRouter><App /></HashRouter>
  </StrictMode>
);
