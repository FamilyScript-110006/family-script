"use client";

import { useEffect, useRef, useState } from "react";
import type { Map as GLMap } from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import type { Journey } from "./journeys";

type Point = [number, number];
const token = process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN;
const previous = "#f5a8c0";
const current = "#52e4c5";

async function locate(
  name: string,
  signal: AbortSignal,
): Promise<Point | undefined> {
  const query = new URLSearchParams({
    q: name,
    limit: "1",
    autocomplete: "false",
    access_token: token!,
  });
  const response = await fetch(
    "https://api.mapbox.com/search/geocode/v6/forward?" + query,
    { signal, cache: "no-store" },
  );
  if (!response.ok)
    throw new Error(
      "Mapbox could not look up places. Check the access token and connection.",
    );
  return (await response.json()).features[0]?.geometry.coordinates;
}

export default function MigrationMap({ routes }: { routes: Journey[] }) {
  const container = useRef<HTMLDivElement>(null);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!token || !container.current) return;
    const element = container.current;
    const controller = new AbortController();
    const { signal } = controller;
    let map: GLMap | undefined;
    let observer: ResizeObserver | undefined;
    async function draw() {
      setMessage("Loading map…");
      const { default: gl } = await import("mapbox-gl");
      if (signal.aborted) return;
      const view = new gl.Map({
        container: element,
        accessToken: token,
        style: "mapbox://styles/mapbox/dark-v11",
        center: [79, 23],
        zoom: 2,
        projection: "mercator",
      });
      map = view;
      observer = new ResizeObserver(() => view.resize());
      observer.observe(element);
      view.addControl(
        new gl.NavigationControl({ showCompass: false }),
        "top-right",
      );
      view.on("error", () => {
        if (!signal.aborted) setMessage("Mapbox could not load the map.");
      });
      const loaded = new Promise<void>((resolve) =>
        view.once("load", () => resolve()),
      );
      const names = [...new Set(routes.flatMap((r) => r.places))];
      const points = new Map<string, Point>();
      for (let i = 0; i < names.length; i += 5) {
        await Promise.all(
          names.slice(i, i + 5).map(async (name) => {
            const point = await locate(name, signal);
            if (point) points.set(name, point);
          }),
        );
      }
      await loaded;
      if (signal.aborted) return;
      const bounds = new gl.LngLatBounds();
      const lines: Point[][] = [];
      const markers = new Map<
        string,
        { point: Point; name: string; active: boolean }
      >();
      for (const route of routes) {
        let last: Point | undefined;
        route.places.forEach((name, index) => {
          const point = points.get(name);
          if (point) {
            bounds.extend(point);
            if (last) lines.push([last, point]);
            const key = point.join(",");
            const active =
              !!markers.get(key)?.active ||
              (route.current && index === route.places.length - 1);
            markers.set(key, { point, name, active });
          }
          last = point;
        });
      }
      if (lines.length) {
        view.addSource("moves", {
          type: "geojson",
          data: {
            type: "Feature",
            properties: {},
            geometry: { type: "MultiLineString", coordinates: lines },
          },
        });
        view.addLayer({
          id: "moves",
          source: "moves",
          type: "line",
          paint: { "line-color": previous, "line-width": 2.5 },
        });
      }
      for (const { point, name, active } of markers.values()) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "rounded-full border-2 border-white shadow-lg";
        button.style.backgroundColor = active ? current : previous;
        button.style.width = button.style.height = active ? "18px" : "12px";
        if (active) button.style.boxShadow = "0 0 0 6px #52e4c53b";
        button.title = active ? name + " (current)" : name;
        new gl.Marker({ element: button })
          .setLngLat(point)
          .setPopup(
            new gl.Popup({ offset: 12, className: "text-black" }).setText(
              button.title,
            ),
          )
          .addTo(view);
        button.setAttribute("aria-label", button.title);
      }
      if (markers.size)
        view.fitBounds(bounds, { padding: 46, maxZoom: 8, duration: 0 });
      const missing = names.filter((name) => !points.has(name));
      setMessage(
        missing.length ? "Could not locate " + missing.join(", ") : "",
      );
    }
    draw().catch((error) => {
      if (!signal.aborted)
        setMessage(error instanceof Error ? error.message : "Map unavailable.");
    });
    return () => {
      controller.abort();
      observer?.disconnect();
      map?.remove();
    };
  }, [routes]);
  return (
    <>
      <div
        ref={container}
        className="relative w-full aspect-[1.86] min-h-52 max-h-96 overflow-hidden rounded-xl border border-white/10 bg-[#272525]"
      >
        {!token && (
          <p className="absolute inset-0 grid place-items-center px-5 text-center text-sm text-white/70">
            Map unavailable. Configure NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN to show
            routes.
          </p>
        )}
      </div>
      {message && (
        <p role="status" className="mt-2 text-xs">
          {message}
        </p>
      )}
      <div className="mt-2 flex gap-4 text-xs text-white/75">
        <span>
          <span style={{ color: previous }}>●</span> Previous
        </span>
        <span>
          <span style={{ color: current }}>●</span> Current
        </span>
      </div>
    </>
  );
}
