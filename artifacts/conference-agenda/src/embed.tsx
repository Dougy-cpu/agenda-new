import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRoot } from "react-dom/client";
import { setBaseUrl } from "@workspace/api-client-react";
import AgendaPage, { EmbedBaseUrlContext } from "./pages/AgendaPage";
import embedCss from "./embed.css?inline";

const EMBED_BASE = "https://agenda.hranalyticssummit.com";

setBaseUrl(EMBED_BASE);

const target = document.querySelector("[data-hr-agenda]") as HTMLElement | null;

if (target) {
  // Inject Figtree font
  const fontLink = document.createElement("link");
  fontLink.rel = "stylesheet";
  fontLink.href =
    "https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;700;800;900&display=swap";
  document.head.appendChild(fontLink);

  // Inject scoped CSS as a global <style> tag.
  // All rules inside are scoped to #hr-agenda-root so they won't affect
  // other Squarespace page styles.
  const styleEl = document.createElement("style");
  styleEl.textContent = embedCss as string;
  document.head.appendChild(styleEl);

  // Create the root container (CSS is scoped to this ID)
  const container = document.createElement("div");
  container.id = "hr-agenda-root";
  target.appendChild(container);

  const queryClient = new QueryClient();

  createRoot(container).render(
    <EmbedBaseUrlContext.Provider value={EMBED_BASE}>
      <QueryClientProvider client={queryClient}>
        <AgendaPage isEmbed={true} />
      </QueryClientProvider>
    </EmbedBaseUrlContext.Provider>
  );
}
