"use client";

import "leaflet/dist/leaflet.css";
import type { LatLngTuple, Map as LeafletMap } from "leaflet";
import { useEffect, useRef } from "react";
import type { MapTiles } from "@/lib/mapTiles";
import { messages } from "@/messages";
import styles from "./ReportMap.module.css";

const CLOSEST_ZOOM = 18;

interface Place {
  latitude: number;
  longitude: number;
}

interface Props {
  pin: Place;
  device: (Place & { accuracyM: number | null }) | null;
  distanceM: number | null;
  tiles: MapTiles;
}

export function ReportMap({ pin, device, distanceM, tiles }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  // Plain values, so that the map is only drawn again when a place changes.
  const { latitude, longitude } = pin;
  const deviceLatitude = device?.latitude;
  const deviceLongitude = device?.longitude;
  const accuracyM = device?.accuracyM ?? null;
  const { url, attribution } = tiles;

  useEffect(() => {
    let map: LeafletMap | undefined;
    let isCurrent = true;
    // Leaflet needs a browser, so it cannot be loaded on the server.
    void import("leaflet").then(({ default: L }) => {
      if (!isCurrent || !frame.current) {
        return;
      }
      // Without the mouse wheel, so that the page still scrolls over the map.
      map = L.map(frame.current, { scrollWheelZoom: false });
      L.tileLayer(url, { attribution, maxZoom: 19 }).addTo(map);
      const place: LatLngTuple = [latitude, longitude];
      const bounds = L.latLngBounds([place]);
      const mark = (at: LatLngTuple, className: string) =>
        L.marker(at, {
          icon: L.divIcon({ className, iconSize: [18, 18] }),
          interactive: false,
          keyboard: false,
        });

      if (deviceLatitude !== undefined && deviceLongitude !== undefined) {
        const phone: LatLngTuple = [deviceLatitude, deviceLongitude];
        bounds.extend(phone);
        if (accuracyM !== null) {
          bounds.extend(L.latLng(phone).toBounds(accuracyM * 2));
          L.circle(phone, {
            radius: accuracyM,
            className: styles.accuracy,
            interactive: false,
          }).addTo(map);
        }
        L.polyline([place, phone], {
          className: styles.line,
          interactive: false,
        }).addTo(map);
        mark(phone, styles.device).addTo(map);
      }
      mark(place, styles.pin).addTo(map);
      map.fitBounds(bounds, { padding: [32, 32], maxZoom: CLOSEST_ZOOM });
    });
    return () => {
      isCurrent = false;
      map?.remove();
    };
  }, [
    latitude,
    longitude,
    deviceLatitude,
    deviceLongitude,
    accuracyM,
    url,
    attribution,
  ]);

  return (
    <div className={styles.wrapper}>
      <div
        ref={frame}
        className={styles.map}
        role="region"
        aria-label={messages.map.label}
      />
      <ul className={styles.legend}>
        <li>
          <span className={styles.pin} />
          {messages.map.pin}
        </li>
        <li>
          {device && <span className={styles.device} />}
          {device
            ? `${messages.map.device}, ${
                accuracyM === null
                  ? messages.map.accuracyUnknown
                  : messages.map.accuracy(accuracyM)
              }`
            : messages.map.noDevice}
        </li>
      </ul>
      {distanceM !== null && (
        <p className={styles.distance}>{messages.map.distance(distanceM)}</p>
      )}
    </div>
  );
}
