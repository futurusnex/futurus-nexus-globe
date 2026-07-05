import { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Feature, Point } from "geojson";

type EonetEvent = {
  id: string;
  title: string;
  categories: { id: string; title: string }[];
  geometry: { date: string; type: string; coordinates: number[] }[];
};

const CATEGORY_COLORS: Record<string, string> = {
  wildfires: "#ff6b35",
  severeStorms: "#a78bfa",
  volcanoes: "#f43f5e",
  seaLakeIce: "#38bdf8",
  earthquakes: "#facc15",
  floods: "#22d3ee",
  drought: "#eab308",
  dustHaze: "#d97706",
  landslides: "#f97316",
  manmade: "#94a3b8",
  snow: "#e0f2fe",
  tempExtremes: "#ef4444",
  waterColor: "#14b8a6",
};

const DEFAULT_LAYERS = [
  "wildfires",
  "severeStorms",
  "volcanoes",
  "seaLakeIce",
  "earthquakes",
  "floods",
];

const OPENFREEMAP_LIBERTY_STYLE = "https://tiles.openfreemap.org/styles/liberty";

export function OsintMap() {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [events, setEvents] = useState<EonetEvent[]>([]);
  const [enabled, setEnabled] = useState<Record<string, boolean>>(
    Object.fromEntries(Object.keys(CATEGORY_COLORS).map((k) => [k, DEFAULT_LAYERS.includes(k)])),
  );
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!containerRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: OPENFREEMAP_LIBERTY_STYLE,
      center: [-46.63, -23.55],
      zoom: 2.15,
      bearing: -18,
      pitch: 34,
      minZoom: 1.1,
      maxPitch: 70,
      renderWorldCopies: false,
      attributionControl: { compact: true },
      canvasContextAttributes: { antialias: true },
    });
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
    mapRef.current = map;

    const configureOpenFreeMap3D = () => {
      map.setProjection({ type: "globe" });
      map.setSky({
        "sky-color": "#07111f",
        "horizon-color": "#dbeafe",
        "fog-color": "#0b1020",
        "fog-ground-blend": 0.42,
        "horizon-fog-blend": 0.72,
        "sky-horizon-blend": 0.64,
        "atmosphere-blend": 0.9,
      });
      if (map.getLayer("building-3d")) {
        map.setPaintProperty("building-3d", "fill-extrusion-opacity", 0.92);
      }
      map.resize();
    };

    map.on("load", () => {
      configureOpenFreeMap3D();
      map.addSource("eonet", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "eonet-glow",
        type: "circle",
        source: "eonet",
        paint: {
          "circle-radius": 18,
          "circle-color": ["get", "color"],
          "circle-opacity": 0.18,
          "circle-blur": 0.6,
        },
      });
      map.addLayer({
        id: "eonet-point",
        type: "circle",
        source: "eonet",
        paint: {
          "circle-radius": 5,
          "circle-color": ["get", "color"],
          "circle-stroke-color": "#0b0d12",
          "circle-stroke-width": 1.5,
        },
      });

      map.on("click", "eonet-point", (e) => {
        const f = e.features?.[0];
        if (!f) return;
        const coords = (f.geometry as Point).coordinates.slice() as [number, number];
        new maplibregl.Popup({ offset: 12, className: "osint-popup" })
          .setLngLat(coords)
          .setHTML(
            `<div style="font-family:ui-sans-serif;color:#e6edf7">
              <div style="font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:${f.properties?.color};margin-bottom:4px">${f.properties?.category}</div>
              <div style="font-size:13px;font-weight:600;max-width:240px">${f.properties?.title}</div>
              <div style="font-size:11px;color:#8b95a7;margin-top:6px">${f.properties?.date}</div>
            </div>`,
          )
          .addTo(map);
      });
      map.on("mouseenter", "eonet-point", () => (map.getCanvas().style.cursor = "pointer"));
      map.on("mouseleave", "eonet-point", () => (map.getCanvas().style.cursor = ""));
    });

    const resizeMap = () => map.resize();
    const resizeFrame = window.requestAnimationFrame(resizeMap);
    window.addEventListener("resize", resizeMap);

    return () => {
      window.cancelAnimationFrame(resizeFrame);
      window.removeEventListener("resize", resizeMap);
      map.remove();
    };
  }, []);

  useEffect(() => {
    let alive = true;
    fetch("https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=200")
      .then((r) => r.json())
      .then((d) => {
        if (!alive) return;
        setEvents(d.events ?? []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      const src = map.getSource("eonet") as maplibregl.GeoJSONSource | undefined;
      if (!src) return;
      const features: Feature[] = [];
      for (const ev of events) {
        const cat = ev.categories[0];
        if (!cat || !enabled[cat.id]) continue;
        const g = ev.geometry[ev.geometry.length - 1];
        if (!g) continue;
        const coords = g.type === "Point" ? g.coordinates : g.coordinates[0];
        if (!Array.isArray(coords) || coords.length < 2) continue;
        features.push({
          type: "Feature",
          geometry: { type: "Point", coordinates: [coords[0] as number, coords[1] as number] },
          properties: {
            title: ev.title,
            category: cat.title,
            color: CATEGORY_COLORS[cat.id] ?? "#a78bfa",
            date: new Date(g.date).toUTCString(),
          },
        });
      }
      src.setData({ type: "FeatureCollection", features });
    };
    if (map.isStyleLoaded()) apply();
    else map.once("load", apply);
  }, [events, enabled]);

  const visibleCount = events.filter((e) => enabled[e.categories[0]?.id]).length;

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#05070c]">
      <div className="absolute inset-0">
        <div ref={containerRef} className="h-full w-full" />
      </div>

      {/* Top-left brand */}
      <div className="pointer-events-none absolute left-5 top-5 z-10">
        <div className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 backdrop-blur-xl">
          <div className="text-[10px] font-semibold tracking-[0.28em] text-white/50">FUTURUSNEXUS</div>
          <div className="mt-1 text-sm font-semibold text-white">OSINT · Live Earth Events</div>
          <div className="mt-2 flex items-center gap-2 text-[11px] text-white/60">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            {loading ? "syncing NASA EONET…" : `${visibleCount} of ${events.length} events`}
          </div>
        </div>
      </div>

      {/* Layer panel */}
      <div className="absolute right-5 top-5 z-10 w-64">
        <div className="rounded-xl border border-white/10 bg-white/[0.04] p-4 backdrop-blur-xl">
          <div className="mb-3 flex items-center justify-between">
            <div className="text-[10px] font-semibold tracking-[0.24em] text-white/50">LAYERS</div>
            <div className="text-[10px] text-white/40">EONET v3</div>
          </div>
          <div className="space-y-1.5">
            {Object.keys(CATEGORY_COLORS).map((k) => (
              <label
                key={k}
                className="flex cursor-pointer items-center justify-between rounded-md px-2 py-1.5 hover:bg-white/5"
              >
                <span className="flex items-center gap-2.5">
                  <span
                    className="h-2.5 w-2.5 rounded-full ring-2 ring-white/10"
                    style={{ backgroundColor: CATEGORY_COLORS[k] }}
                  />
                  <span className="text-xs capitalize text-white/80">
                    {k.replace(/([A-Z])/g, " $1").trim()}
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={enabled[k]}
                  onChange={(e) => setEnabled((s) => ({ ...s, [k]: e.target.checked }))}
                  className="h-3.5 w-3.5 accent-violet-500"
                />
              </label>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom status */}
      <div className="pointer-events-none absolute bottom-5 left-5 z-10">
        <div className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-[10px] tracking-[0.2em] text-white/50 backdrop-blur-xl">
          BASEMAP · OPENFREEMAP LIBERTY · GLOBE 3D
        </div>
      </div>

      {/* Scanlines overlay */}
      <div
        className="pointer-events-none absolute inset-0 z-[5] opacity-[0.04] mix-blend-overlay"
        style={{
          backgroundImage:
            "repeating-linear-gradient(0deg, #fff 0, #fff 1px, transparent 1px, transparent 3px)",
        }}
      />
    </div>
  );
}
