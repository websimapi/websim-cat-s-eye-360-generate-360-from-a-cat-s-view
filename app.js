import * as L from "leaflet";

let map, marker;
const defaultCoords = { lat: 48.8566, lng: 2.3522 }; // Paris default
const mapEl = document.getElementById("map");
const searchInput = document.getElementById("search");
const geocodeBtn = document.getElementById("geocodeBtn");
const generateBtn = document.getElementById("generateBtn");
const locateBtn = document.getElementById("locateBtn");
const heightInput = document.getElementById("height");
const heightVal = document.getElementById("heightVal");
const timeOfDay = document.getElementById("timeOfDay");
const mood = document.getElementById("mood");
const viewerWrap = document.getElementById("viewerWrap");
const viewerEl = document.getElementById("viewer");
const placeholder = document.getElementById("placeholder");
const downloadLink = document.getElementById("downloadLink");
const controlsBottom = document.getElementById("controlsBottom");
const regenerateBtn = document.getElementById("regenerateBtn");

heightVal.textContent = `${heightInput.value} cm`;
heightInput.addEventListener("input", () => {
  heightVal.textContent = `${heightInput.value} cm`;
});

// initialize map
function initMap() {
  map = L.map(mapEl).setView([defaultCoords.lat, defaultCoords.lng], 14);

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: "© OpenStreetMap contributors",
  }).addTo(map);

  marker = L.marker([defaultCoords.lat, defaultCoords.lng], { draggable: true }).addTo(map);

  map.on("click", (e) => {
    setMarker(e.latlng.lat, e.latlng.lng);
  });

  marker.on("dragend", (e) => {
    const p = e.target.getLatLng();
    setMarker(p.lat, p.lng);
  });
}

function setMarker(lat, lng) {
  marker.setLatLng([lat, lng]);
  map.panTo([lat, lng], { animate: true });
  searchInput.value = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

// geocode using Nominatim (simple client-side call)
async function geocode(q) {
  if (!q) return;
  // if looks like lat,lng
  const latlngMatch = q.trim().match(/^(-?\d+(\.\d+)?),\s*(-?\d+(\.\d+)?)$/);
  if (latlngMatch) {
    setMarker(parseFloat(latlngMatch[1]), parseFloat(latlngMatch[3]));
    map.setView([parseFloat(latlngMatch[1]), parseFloat(latlngMatch[3])], 17);
    return;
  }

  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(q)}&limit=1`);
    const results = await res.json();
    if (results && results[0]) {
      const lat = parseFloat(results[0].lat);
      const lon = parseFloat(results[0].lon);
      setMarker(lat, lon);
      map.setView([lat, lon], 17);
    } else {
      alert("Location not found. Try a different query.");
    }
  } catch (err) {
    console.error(err);
    alert("Geocoding failed. Check your network.");
  }
}

geocodeBtn.addEventListener("click", () => geocode(searchInput.value.trim()));
searchInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") geocode(searchInput.value.trim());
});
locateBtn.addEventListener("click", () => {
  if (!navigator.geolocation) {
    alert("Geolocation not supported.");
    return;
  }
  navigator.geolocation.getCurrentPosition((pos) => {
    setMarker(pos.coords.latitude, pos.coords.longitude);
    map.setView([pos.coords.latitude, pos.coords.longitude], 17);
  }, (err) => {
    alert("Could not get your location.");
  });
});

// Helper to build a descriptive prompt for the image generator
function buildPrompt({ lat, lng, heightCm, timeDesc, moodDesc }) {
  // instruct the model to create a 360° equirectangular image (2:1)
  // from a cat's perspective — low to the ground, slightly lower vantage point.
  const prompt = [
    `360° equirectangular photorealistic image (2:1 aspect, e.g. 2048x1024)`,
    `Perspective: a curious domestic cat standing at ground level, camera at ${heightCm} cm above ground, viewpoint low and slightly forward as a cat would see.`,
    `Location: view at latitude ${lat.toFixed(6)}, longitude ${lng.toFixed(6)} — capture nearby scene elements (ground textures, nearby objects at cat-eye height).`,
    `Time: ${timeDesc}.`,
    `Scene mood/details: ${moodDesc || "neutral"}.`,
    `Style: high dynamic range, natural colors, sharp details at close range, realistic scale for a cat's vantage (emphasize low-angle foreground).`,
    `Output requirements: equirectangular panorama suitable for 360° viewers, no UI elements, minimal people or faces (if present, blurred), avoid logos and text.`,
  ].join(" ");
  return prompt;
}

// Generate image using websim.imageGen (global websim object provided in environment)
async function generateImage() {
  const pos = marker.getLatLng();
  const lat = pos.lat;
  const lng = pos.lng;
  const heightCm = parseInt(heightInput.value, 10);
  const timeDesc = timeOfDay.value;
  const moodDesc = mood.value.trim();
  const prompt = buildPrompt({ lat, lng, heightCm, timeDesc, moodDesc });

  // show loading state
  generateBtn.disabled = true;
  generateBtn.textContent = "Generating… (may take a bit)";
  placeholder.innerHTML = `<p>Generating 360° image for ${lat.toFixed(5)}, ${lng.toFixed(5)} — this may take 20–60 seconds depending on load. Please wait.</p>`;

  // ensure viewer area is hidden while generating
  viewerEl.style.display = "none";
  placeholder.style.display = "flex";
  controlsBottom.style.display = "none";

  try {
    // Request an equirectangular 2:1 image (2048x1024) - high enough for mobile and desktop
    // websim is available globally in the environment specified by the platform.
    const result = await websim.imageGen({
      prompt,
      width: 2048,
      height: 1024,
      // you can add seed or other parameters if desired
    });

    if (!result || !result.url) throw new Error("No image URL returned");

    // display in pannellum viewer
    showPanorama(result.url);

    // prepare download link
    downloadLink.href = result.url;
    downloadLink.style.display = "inline-block";
    controlsBottom.style.display = "flex";
  } catch (err) {
    console.error("Image generation failed:", err);
    alert("Image generation failed. See console for details.");
    placeholder.innerHTML = `<p class="error">Failed to generate image.</p>`;
  } finally {
    generateBtn.disabled = false;
    generateBtn.textContent = "Generate 360 Image";
  }
}

function showPanorama(url) {
  // clear previous viewer container
  viewerEl.innerHTML = "";
  viewerEl.style.display = "block";
  placeholder.style.display = "none";

  // pannellum expects an object config or loadImage
  // create a simple container element
  // ensure we remove any previous viewer instances by reusing the same div
  pannellum.viewer("viewer", {
    type: "equirectangular",
    panorama: url,
    autoLoad: true,
    showControls: true,
    compass: true,
    hfov: 110,
  });
}

// event listeners
generateBtn.addEventListener("click", async () => {
  await generateImage();
});

regenerateBtn.addEventListener("click", async () => {
  await generateImage();
});

// initialize app
initMap();

// set initial search input
searchInput.value = `${defaultCoords.lat}, ${defaultCoords.lng}`;
setMarker(defaultCoords.lat, defaultCoords.lng);
map.setView([defaultCoords.lat, defaultCoords.lng], 14);

// Small accessibility: allow keyboard focus
document.addEventListener("keydown", (e) => {
  if (e.key === "g" && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    generateBtn.click();
  }
});