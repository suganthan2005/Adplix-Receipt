import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./styles.css";

const Page =
  new URLSearchParams(window.location.search).get("pay") === "1"
    ? React.lazy(() => import("./components/PaymentPage.jsx"))
    : App;

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <React.Suspense fallback={<p role="status">Loading…</p>}>
      <Page />
    </React.Suspense>
  </React.StrictMode>,
);
