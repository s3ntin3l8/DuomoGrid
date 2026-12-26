import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { startTheme } from "./theme";
import { settleExitsOnReducedMotion } from "./ui/settleExits";
import "./tokens.css";
import "./styles.css";
import "./ui/ui.css";

startTheme();
settleExitsOnReducedMotion();

const root = document.getElementById("root");
if (!root) throw new Error("Missing root");
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
