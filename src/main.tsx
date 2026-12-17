import React from "react";
import ReactDOM from "react-dom/client";
import { getCurrentWindow } from "@tauri-apps/api/window";
import App from "./App";
import Overlay from "./Overlay";

/**
 * Both windows load this same page. Tauri tells each one its label ("main" or "overlay"),
 * and we render the matching component. In a plain browser (npm run dev) there is no Tauri,
 * so we always show the main app.
 */
const label = "__TAURI_INTERNALS__" in window ? getCurrentWindow().label : "main";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>{label === "overlay" ? <Overlay /> : <App />}</React.StrictMode>,
);
