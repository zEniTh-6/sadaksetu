import { colors } from "@sadaksetu/tokens";
import { config } from "../config";
import { PIN_IMAGES } from "./issuePins";
import { leafletScript, leafletStyles } from "./leafletFiles";

export const CITY_CENTRE = { latitude: 16.8524, longitude: 74.5815 };

const pinIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="48" viewBox="0 0 40 48"><path d="M20 1C10 1 2 9 2 19c0 12 18 28 18 28s18-16 18-28C38 9 30 1 20 1Z" fill="${colors.primary}" stroke="${colors.surface}" stroke-width="2"/><circle cx="20" cy="19" r="7" fill="${colors.gold}"/></svg>`;

const startScript = `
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
  }).on("tileerror", function (event) {
    tell({ type: "tilesFailed" });
    showCoarser(this, event);
  }).addTo(map);

  // Without signal, the phone may still have the pictures of a smaller scale.
  // They are stretched behind the missing one, the sharpest on top.
  function showCoarser(layer, event) {
    var at = event.coords;
    var images = [], sizes = [], places = [];
    for (var step = 1; step <= 5 && at.z - step >= 0; step++) {
      var scale = Math.pow(2, step);
      var x = Math.floor(at.x / scale), y = Math.floor(at.y / scale);
      images.push('url("' + L.Util.template(layer._url, {
        s: layer._getSubdomain({ x: x, y: y }), x: x, y: y, z: at.z - step, r: ""
      }) + '")');
      sizes.push(256 * scale + "px");
      places.push(-256 * (at.x - x * scale) + "px " + -256 * (at.y - y * scale) + "px");
    }
    event.tile.style.backgroundImage = images.join(",");
    event.tile.style.backgroundSize = sizes.join(",");
    event.tile.style.backgroundPosition = places.join(",");
    event.tile.src = L.Util.emptyImageUrl;
    // Leaflet hides a picture that failed.
    L.DomUtil.addClass(event.tile, "leaflet-tile-loaded");
  }

  var phone = null;
  window.showPhone = function (latitude, longitude, accuracyM) {
    if (phone) { phone.remove(); }
    phone = L.circle([latitude, longitude], {
      radius: accuracyM, color: "${colors.textGreen}", weight: 1,
      fillColor: "${colors.sage}", fillOpacity: 0.2, interactive: false
    }).addTo(map);
  };
`;

const pickerScript = `
  var icon = L.divIcon({
    html: ${JSON.stringify(pinIcon)},
    className: "", iconSize: [40, 48], iconAnchor: [20, 47]
  });
  var marker = null;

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
      map.setView([latitude, longitude], 17, { animate: false });
    }
  };
  window.lookAt = function (latitude, longitude) {
    if (!marker) {
      map.setView([latitude, longitude], 16, { animate: false });
    }
  };
  window.fixPin = function () {
    marker.dragging.disable();
    map.dragging.disable();
    map.off("click");
  };
  window.showOwnPin = function (latitude, longitude) {
    L.circleMarker([latitude, longitude], {
      radius: 9, color: "${colors.primary}", weight: 3,
      fillColor: "${colors.gold}", fillOpacity: 1, interactive: false
    }).addTo(map);
    map.fitBounds([marker.getLatLng(), [latitude, longitude]], {
      paddingTopLeft: [40, 60], paddingBottomRight: [40, 30], animate: false
    });
  };
  map.on("click", function (event) {
    place(event.latlng.lat, event.latlng.lng);
    tellPin();
  });
  tell({ type: "ready" });
`;

const issuesScript = `
  var images = ${JSON.stringify(PIN_IMAGES)};
  var pins = L.layerGroup().addTo(map);
  var selected = { id: null, place: null };
  // The card below the map makes it smaller, which can hide the tapped pin.
  function showSelected() {
    if (selected.place) {
      map.panInside(selected.place, {
        paddingTopLeft: [40, 80], paddingBottomRight: [40, 30]
      });
    }
  }
  map.on("resize", showSelected);
  window.showPins = function (issues, selectedId) {
    pins.clearLayers();
    if (selectedId !== selected.id) {
      var issue = issues.find(function (one) { return one.id === selectedId; });
      selected = {
        id: selectedId, place: issue ? [issue.latitude, issue.longitude] : null
      };
      showSelected();
    }
    issues.forEach(function (issue) {
      var image = images[issue.kind];
      var isSelected = issue.id === selectedId;
      L.marker([issue.latitude, issue.longitude], {
        icon: L.divIcon({
          html: '<div role="img" aria-label="' + image.label + '"' +
            (isSelected ? ' class="selected"' : "") + ">" + image.svg + "</div>",
          className: "", iconSize: [48, 48], iconAnchor: [24, 47]
        }),
        zIndexOffset: isSelected ? 1000 : 0
      }).on("click", function () {
        tell({ type: "issue", id: issue.id });
      }).addTo(pins);
    });
  };
  window.goTo = function (latitude, longitude) {
    map.setView([latitude, longitude], Math.max(map.getZoom(), 16));
  };
  function tellArea() {
    var area = map.getBounds();
    tell({
      type: "area",
      minLat: area.getSouth(), minLng: area.getWest(),
      maxLat: area.getNorth(), maxLng: area.getEast()
    });
  }
  map.on("moveend", tellArea);
  tell({ type: "ready" });
  tellArea();
`;

const buildPage = (script: string) => `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, user-scalable=no" />
    <style>${leafletStyles}</style>
    <style>html, body, #map { height: 100%; margin: 0; background: ${colors.greenPale}; }
      .leaflet-marker-icon > div { width: 48px; text-align: center; }
      .selected { transform: scale(1.25); transform-origin: 50% 100%; }</style>
  </head>
  <body>
    <div id="map"></div>
    <script>${leafletScript}</script>
    <script>${startScript}${script}</script>
  </body>
</html>`;

export const mapPage = buildPage(pickerScript);
export const issueMapPage = buildPage(issuesScript);
