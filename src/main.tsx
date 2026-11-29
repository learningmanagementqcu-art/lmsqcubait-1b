import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { WorkspaceProvider } from "./app/WorkspaceContext";
import "../styles.css";

ReactDOM.createRoot(document.getElementById("app")!).render(
  <WorkspaceProvider><App /></WorkspaceProvider>
);
