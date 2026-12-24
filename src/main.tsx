import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import "@fontsource-variable/figtree";
import "./lib/install";
import "./styles.css";
import App from "./App";
import { AuthProvider } from "./lib/auth";
import { keepUpdated } from "./lib/update";

keepUpdated();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
