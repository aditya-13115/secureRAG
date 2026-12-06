import React from "react";
import ReactDOM from "react-dom/client";

import { SignInGate } from "./components/SignInGate";
import "./index.css";

ReactDOM.createRoot(
  document.getElementById(
    "root"
  )!
).render(
  <React.StrictMode>
    <SignInGate />
  </React.StrictMode>
);