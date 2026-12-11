import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { UiProvider } from "./ui/UiProvider.tsx";
import "./ui/tokens.css";
import "./styles.css";

// In development, ?gallery shows every component in place of the app. The import is only reached
// in development, so the gallery stays out of the built app.
const Gallery = import.meta.env.DEV && new URLSearchParams(window.location.search).has("gallery") ? lazy(() => import("./ui/Gallery.tsx").then((module) => ({ default: module.Gallery }))) : null;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <UiProvider>
      {Gallery ? (
        <Suspense fallback={null}>
          <Gallery />
        </Suspense>
      ) : (
        <App />
      )}
    </UiProvider>
  </StrictMode>,
);
