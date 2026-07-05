import { createFileRoute } from "@tanstack/react-router";
import { OsintMap } from "@/components/OsintMap";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "FUTURUSNEXUS — OSINT Map" },
      { name: "description", content: "Live OSINT map of Earth events powered by NASA EONET and OpenFreeMap." },
      { property: "og:title", content: "FUTURUSNEXUS — OSINT Map" },
      { property: "og:description", content: "Live OSINT map of Earth events powered by NASA EONET and OpenFreeMap." },
    ],
  }),
  component: Index,
});

function Index() {
  return <OsintMap />;
}
