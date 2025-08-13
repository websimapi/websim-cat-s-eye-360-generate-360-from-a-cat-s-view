import * as L from "leaflet";

let map, marker, pannellumViewer;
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
const pawOverlay = document.getElementById("pawOverlay");
const exitFsBtn = document.getElementById("exitFsBtn");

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
  // NOTE: avoid using the literal word for the animal.
  // We describe the vantage instead: low-to-the-ground, small quadruped viewpoint,
  // camera height set explicitly so the generator understands the low perspective.
  const prompt = [
    `360° equirectangular photorealistic image (2:1 aspect, e.g. 2048x1024).`,
    `Perspective: ground-level vantage from a small, low-to-the-ground quadruped — camera positioned at ${heightCm} cm above the surface, low and slightly forward to emphasize foreground textures and low-angle perspective.`,
    `Location: capture the scene at latitude ${lat.toFixed(6)}, longitude ${lng.toFixed(6)} — emphasize nearby ground details, low objects, and things that would appear prominent from a short height.`,
    `Time: ${timeDesc}.`,
    `Scene mood/details: ${moodDesc || "neutral"}.`,
    `Style: high dynamic range, natural colors, realistic scale for a short height vantage, sharp close-range detail, slight wide-angle distortion appropriate for immersive panoramas.`,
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

    // attempt to enter fullscreen for immersive experience
    tryEnterFullscreen();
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

  // initialize pannellum viewer (reuse viewer div)
  // If a previous instance exists, there's no public destroy method; replace container
  pannellumViewer = pannellum.viewer("viewer", {
    type: "equirectangular",
    panorama: url,
    autoLoad: true,
    showControls: true,
    compass: true,
    hfov: 110,
  });

  // show paw overlay on pointer/tap events. For mobile, listen for touchstart.
  // We'll show the paw briefly to simulate a playful paw tap into the scene.
  const showPaw = (clientX, clientY) => {
    // position the paw a bit lower center for realism
    pawOverlay.style.display = "block";
    pawOverlay.classList.remove("paw-animate");
    // force reflow to restart animation
    void pawOverlay.offsetWidth;
    pawOverlay.classList.add("paw-animate");
    // auto-hide after animation duration (1.2s)
    setTimeout(() => {
      pawOverlay.style.display = "none";
    }, 1200);
  };

  // click/tap on the viewer element toggles paw animation
  viewerEl.addEventListener("click", (ev) => {
    showPaw(ev.clientX, ev.clientY);
  }, { passive: true });

  viewerEl.addEventListener("touchstart", (ev) => {
    showPaw(ev.touches?.[0]?.clientX, ev.touches?.[0]?.clientY);
  }, { passive: true });
}

// Enter fullscreen for viewerWrap; show exit button
async function tryEnterFullscreen() {
  if (!document.fullscreenElement) {
    try {
      if (viewerWrap.requestFullscreen) {
        await viewerWrap.requestFullscreen();
      } else if (viewerWrap.webkitRequestFullscreen) {
        await viewerWrap.webkitRequestFullscreen();
      }
      exitFsBtn.style.display = "inline-block";
    } catch (err) {
      // ignore failures, user may have blocked fullscreen
      console.warn("Fullscreen failed:", err);
    }
  }
}

// exit fullscreen button
exitFsBtn.addEventListener("click", async () => {
  try {
    if (document.exitFullscreen) {
      await document.exitFullscreen();
    } else if (document.webkitExitFullscreen) {
      await document.webkitExitFullscreen();
    }
  } catch (err) {
    console.warn("Exit fullscreen failed", err);
  }
});

// Keep exit button visibility in sync with fullscreen state
document.addEventListener("fullscreenchange", () => {
  if (document.fullscreenElement) {
    exitFsBtn.style.display = "inline-block";
  } else {
    exitFsBtn.style.display = "none";
  }
});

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