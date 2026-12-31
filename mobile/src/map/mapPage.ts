import { colors } from "@sadaksetu/tokens";
import { config } from "../config";
import { leafletScript, leafletStyles } from "./leafletFiles";

export const CITY_CENTRE = { latitude: 16.8524, longitude: 74.5815 };

const pinIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="48" viewBox="0 0 40 48"><path d="M20 1C10 1 2 9 2 19c0 12 18 28 18 28s18-16 18-28C38 9 30 1 20 1Z" fill="${colors.primary}" stroke="${colors.surface}" stroke-width="2"/><circle cx="20" cy="19" r="7" fill="${colors.gold}"/></svg>`;

const mapScript = `
  function tell(message) {
    window.ReactNativeWebView.postMessage(JSON.stringify(message));
  }
  var map = L.map("map").setView(
    [${CITY_CENTRE.latitude}, ${CITY_CENTRE.longitude}], 13);
  map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
  L.tileLayer(${JSON.stringify(config.mapTileUrl)}, {
    attribution: ${JSON.stringify(config.mapAttribution)},
    maxZoom: 19,
    referrerPolicy: "origin"
  }).on("tileerror", function () { tell({ type: "tilesFailed" }); }).addTo(map);

  var icon = L.divIcon({
    html: ${JSON.stringify(pinIcon)},
    className: "", iconSize: [40, 48], iconAnchor: [20, 47]
  });
  var marker = null;
  var phone = null;

  function tellPin() {
    var place = marker.getLatLng().wrap();
    tell({ type: "pin", latitude: place.lat, longitude: place.lng });
  }
  function place(latitude, longitude) {
    if (marker) {
      marker.setLatLng([latitude, longitude]);
      return;
    }
    marker = L.marker([latitude, longitude], {
      icon: icon, draggable: true, autoPan: true, keyboard: false
    }).addTo(map).on("dragend", tellPin);
  }
  window.showPin = function (latitude, longitude) {
    place(latitude, longitude);
    if (map.getZoom() < 17 || !map.getBounds().contains([latitude, longitude])) {
      map.setView([latitude, longitude], 17);
    }
  };
  window.fixPin = function () {
    marker.dragging.disable();
    map.dragging.disable();
    map.off("click");
  };
  window.showPhone = function (latitude, longitude, accuracyM) {
    if (phone) { phone.remove(); }
    phone = L.circle([latitude, longitude], {
      radius: accuracyM, color: "${colors.textGreen}", weight: 1,
      fillColor: "${colors.sage}", fillOpacity: 0.2, interactive: false
    }).addTo(map);
  };
  map.on("click", function (event) {
    place(event.latlng.lat, event.latlng.lng);
    tellPin();
  });
  tell({ type: "ready" });
`;

export const mapPage = `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, user-scalable=no" />
    <style>${leafletStyles}</style>
    <style>html, body, #map { height: 100%; margin: 0; background: ${colors.greenPale}; }</style>
  </head>
  <body>
    <div id="map"></div>
    <script>${leafletScript}</script>
    <script>${mapScript}</script>
  </body>
</html>`;
