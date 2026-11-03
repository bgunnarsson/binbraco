import { BinbracoPreview } from "@bgunnarsson/binbraco-react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { App } from "./App.js";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <BinbracoPreview cms={import.meta.env.VITE_CMS_URL}>
        <App />
      </BinbracoPreview>
    </BrowserRouter>
  </StrictMode>,
);
