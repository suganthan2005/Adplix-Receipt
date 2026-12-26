import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./styles.css";

const params = new URLSearchParams(window.location.search);
const Page = params.get("pay") === "1"
  ? React.lazy(() => import("./components/PaymentPage.jsx"))
  : params.get("history") === "1"
    ? React.lazy(() => import("./components/SharedHistory.jsx"))
    : App;

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <React.Suspense fallback={<p role="status">Loading…</p>}>
      <Page />
    </React.Suspense>
  </React.StrictMode>,
);
