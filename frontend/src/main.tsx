import "@fontsource-variable/archivo/wdth.css";
import "./themes";
import "./styles/app.css";
import "./styles/kit.css";
import { createRoot } from "react-dom/client";
import { App } from "./components/App";
import { Gallery } from "./kit/Gallery";
import { connect } from "./net/socket";
import { useApp } from "./state/store";
import { applyTheme, savedTheme } from "./themes";

const theme = savedTheme();
applyTheme(theme);
useApp.getState().setTheme(theme);
// ?kit shows the UI kit gallery instead of the app (see docs/ui-style.md).
if (new URLSearchParams(location.search).has("kit")) createRoot(document.getElementById("root")!).render(<Gallery />);
else {
  connect();
  createRoot(document.getElementById("root")!).render(<App />);
}
