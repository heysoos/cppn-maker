import "@fontsource-variable/archivo/wdth.css";
import "./themes";
import "./styles/app.css";
import { createRoot } from "react-dom/client";
import { App } from "./components/App";
import { connect } from "./net/socket";
import { useApp } from "./state/store";
import { applyTheme, savedTheme } from "./themes";

const theme = savedTheme();
applyTheme(theme);
useApp.getState().setTheme(theme);
connect();
createRoot(document.getElementById("root")!).render(<App />);
