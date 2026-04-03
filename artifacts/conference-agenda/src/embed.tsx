import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRoot } from "react-dom/client";
import { setBaseUrl } from "@workspace/api-client-react";
import AgendaPage from "./pages/AgendaPage";
import styles from "./index.css?inline";

setBaseUrl("https://agenda.hranalyticssummit.com");

const target = document.querySelector("[data-hr-agenda]") as HTMLElement | null;

if (target) {
  const shadow = target.attachShadow({ mode: "open" });

  const fontLink = document.createElement("link");
  fontLink.rel = "stylesheet";
  fontLink.href =
    "https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;700;800;900&display=swap";
  shadow.appendChild(fontLink);

  const styleEl = document.createElement("style");
  styleEl.textContent = styles as string;
  shadow.appendChild(styleEl);

  const container = document.createElement("div");
  shadow.appendChild(container);

  const queryClient = new QueryClient();

  createRoot(container).render(
    <QueryClientProvider client={queryClient}>
      <AgendaPage isEmbed={true} />
    </QueryClientProvider>
  );
}
