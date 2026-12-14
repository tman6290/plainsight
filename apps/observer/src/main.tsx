import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/fonts.css";
import "./styles/tokens.css";
import "./styles/app.css";
import { App } from "./App.js";
import { loadDevice } from "./lib/device.js";
import { registerServiceWorker } from "./lib/pwa.js";

void loadDevice();
registerServiceWorker();

const root = document.getElementById("root");
if (!root) throw new Error("index.html lacks the #root element");
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
