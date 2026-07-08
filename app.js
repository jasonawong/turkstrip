const decoder = new TextDecoder();
const encoder = new TextEncoder();
const THREE_URL = "https://unpkg.com/three@0.164.1/build/three.module.js";

const unlockScreen = document.querySelector("#unlockScreen");
const unlockForm = document.querySelector("#unlockForm");
const unlockInput = document.querySelector("#tripPassword");
const unlockError = document.querySelector("#unlockError");
const app = document.querySelector("#app");
let activeTripData = null;
let threeModulePromise = null;

unlockForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const submitButton = unlockForm.querySelector("button");
  unlockError.textContent = "";
  submitButton.disabled = true;
  submitButton.textContent = "Opening";

  try {
    const data = await decryptPayload(unlockInput.value);
    renderTrip(data);
    unlockInput.value = "";
  } catch (error) {
    unlockError.textContent = "That password did not open the trip hub.";
    unlockInput.focus();
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = "Unlock";
  }
});

async function decryptPayload(password) {
  if (!window.TRIP_PAYLOAD) {
    throw new Error("Missing encrypted payload.");
  }

  const payload = window.TRIP_PAYLOAD;
  const salt = base64ToBytes(payload.salt);
  const iv = base64ToBytes(payload.iv);
  const ciphertext = base64ToBytes(payload.ciphertext);
  const baseKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  const key = await crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt,
      iterations: payload.iterations
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"]
  );
  const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
  return JSON.parse(decoder.decode(plaintext));
}

function base64ToBytes(base64) {
  const raw = atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) {
    bytes[index] = raw.charCodeAt(index);
  }
  return bytes;
}

function renderTrip(data) {
  activeTripData = data;
  document.body.classList.add("unlocked");
  document.title = data.meta.title;
  unlockScreen.hidden = true;
  app.hidden = false;

  app.innerHTML = `
    ${renderHero(data)}
    ${renderNav()}
    ${renderOverview(data)}
    ${renderAgenda(data)}
    ${renderVilla(data)}
    ${renderFood(data)}
    ${renderEssentials(data)}
    ${renderFooter(data)}
    ${renderModal()}
  `;
  bindTripInteractions();
  initFlightScenes();
}

function renderHero(data) {
  const days = daysUntil(data.meta.startDate);

  return `
    <header class="hero" id="top">
      <div class="hero-inner">
        <div class="hero-copy">
          <p class="eyebrow">${escapeHtml(data.meta.kicker)}</p>
          <h1>${escapeHtml(data.meta.title)}</h1>
          <p>${escapeHtml(data.meta.summary)}</p>
          <div class="hero-actions">
            <a class="primary-link" href="#agenda">View agenda</a>
            <a class="secondary-link" href="${mapUrl(data.meta.address)}" target="_blank" rel="noreferrer">Open map</a>
          </div>
        </div>
        <div class="hero-stat-grid" aria-label="Trip highlights">
          ${flightCountdownCard(days)}
          ${statCard(tripDateLabel(data), "trip dates")}
        </div>
      </div>
    </header>
  `;
}

function renderNav() {
  const links = [
    ["Overview", "overview"],
    ["Agenda", "agenda"],
    ["Villa", "villa"],
    ["Food", "food"],
    ["Essentials", "essentials"]
  ];
  return `
    <nav class="site-nav" aria-label="Trip sections">
      <div class="nav-inner">
        ${links.map(([label, id]) => `<a href="#${id}">${label}</a>`).join("")}
      </div>
    </nav>
  `;
}

function renderOverview(data) {
  const cards = [
    ["Check-in", data.meta.checkIn, "Early arrivals can use the grocery and Las Brisas window before the villa opens."],
    ["Check-out", data.meta.checkOut, "The cleaning crew begins at 10:00 AM."],
    ["Good first stop", "IGA / Graceway", "Main grocery store and liquor selection, about 15 minutes from the villa."]
  ];

  return `
    <section class="section" id="overview">
      <div class="section-inner">
        <div class="section-header">
          <h2>Trip at a glance</h2>
          <p>${escapeHtml(data.meta.overview)}</p>
        </div>
        <div class="card-grid">
          ${homeBaseCard(data)}
          ${cards.map(([label, title, body]) => infoCard(label, title, body)).join("")}
        </div>
      </div>
    </section>
  `;
}

function renderAgenda(data) {
  return `
    <section class="section" id="agenda">
      <div class="section-inner">
        <div class="section-header">
          <h2>Daily rhythm</h2>
          <p>Beach time stays central, with one anchor plan each day and simple meals where the house makes more sense.</p>
        </div>
        <div class="agenda-list">
          ${data.agenda.map(renderDay).join("")}
        </div>
      </div>
    </section>
  `;
}

function renderDay(day) {
  const dayIndex = activeTripData.agenda.indexOf(day);
  return `
    <article class="day-card">
      <div class="day-date">
        <div>
          <span class="label">${escapeHtml(day.weekday)}</span>
          <strong>${escapeHtml(day.date)}</strong>
        </div>
        <span>${escapeHtml(day.vibe)}</span>
      </div>
      <div class="day-body">
        <div class="agenda-parts">
          ${agendaPart("Morning", day.morning, day.details, day.itemPhotos, dayIndex)}
          ${agendaPart("Afternoon", day.afternoon, day.details, day.itemPhotos, dayIndex)}
          ${agendaPart("Lunch", day.lunch, day.details, day.itemPhotos, dayIndex)}
          ${agendaPart("Dinner", day.dinner, day.details, day.itemPhotos, dayIndex)}
        </div>
        ${renderDayRouteLink(day)}
        <ul class="tag-row" aria-label="Day tags">
          ${day.tags.map((tag) => `<li class="tag">${escapeHtml(tag)}</li>`).join("")}
        </ul>
      </div>
    </article>
  `;
}

function agendaPart(label, value, details = [], itemPhotos = [], dayIndex = 0) {
  const matchingDetails = details
    .map((detail, detailIndex) => ({ detail, detailIndex }))
    .filter(({ detail }) => detail.slot === label);
  const matchingPhotos = itemPhotos.filter((photo) => photo.slot === label);

  return `
    <div class="agenda-part">
      <b>${escapeHtml(label)}</b>
      ${matchingDetails.length ? "" : `<span>${escapeHtml(value || "Open")}</span>`}
      ${matchingPhotos.length ? `
        <div class="item-photos">
          ${matchingPhotos.map((photo) => `
            <div class="item-photo">
              <img src="${escapeHtml(photo.image)}" alt="${escapeHtml(photo.imageAlt || photo.label)}">
              <span>${escapeHtml(photo.label)}</span>
            </div>
          `).join("")}
        </div>
      ` : ""}
      ${matchingDetails.length ? `
        <div class="detail-buttons">
          ${matchingDetails.map(({ detail, detailIndex }) => detailButton(detail, { dayIndex, detailIndex })).join("")}
        </div>
      ` : ""}
    </div>
  `;
}

function renderDayRouteLink(day) {
  if (!day.map?.mapUrl) {
    return "";
  }
  return `
    <div class="day-route">
      <div>
        <span class="label">Map route</span>
        <strong>${escapeHtml(day.map.title)}</strong>
      </div>
      <a href="${escapeHtml(day.map.mapUrl)}" target="_blank" rel="noreferrer">Open day map</a>
    </div>
  `;
}

function renderVilla(data) {
  const visibleContacts = (data.contacts || []).filter((contact) => !isPhoneContact(contact));

  return `
    <section class="section" id="villa">
      <div class="section-inner">
        <div class="section-header">
          <h2>Villa guide</h2>
          <p>Sapphire Sunsets is the week anchor: pool, beach gear, kayaks, paddleboards, shaded patio, and quick access to Sapodilla Bay.</p>
        </div>
        <div class="contact-grid">
          ${visibleContacts.map(renderContact).join("")}
        </div>
        <div class="guide-layout">
          <div class="guide-card">
            <h3>House highlights</h3>
            <p>${escapeHtml(data.villa.intro)}</p>
            <ul class="plain-list">
              ${data.villa.highlights.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}
            </ul>
          </div>
          <div class="accordion">
            ${data.houseGuide.map(renderDetail).join("")}
          </div>
        </div>
      </div>
    </section>
  `;
}

function renderContact(contact) {
  const value = contact.href
    ? `<a href="${escapeHtml(contact.href)}">${escapeHtml(contact.value)}</a>`
    : `<strong>${escapeHtml(contact.value)}</strong>`;
  return `
    <article class="contact-card">
      <span class="label">${escapeHtml(contact.label)}</span>
      ${value}
    </article>
  `;
}

function isPhoneContact(contact = {}) {
  return contact.href?.startsWith("tel:");
}

function renderDetail(section) {
  return `
    <details>
      <summary>${escapeHtml(section.title)}</summary>
      <div class="detail-body">
        <p>${escapeHtml(section.summary)}</p>
        <ul>
          ${section.items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}
        </ul>
      </div>
    </details>
  `;
}

function renderFood(data) {
  return `
    <section class="section" id="food">
      <div class="section-inner">
        <div class="section-header">
          <h2>Food, drinks, and nights out</h2>
          <p>Reservations matter on island, liquor sales pause on Sundays, and the villa is far enough from central delivery zones that planned meals win.</p>
        </div>
        <div class="card-grid two">
          ${data.food.blocks.map((block) => noteCard(block.title, block.summary, block.items)).join("")}
        </div>
      </div>
    </section>
  `;
}

function renderEssentials(data) {
  return `
    <section class="section" id="essentials">
      <div class="section-inner">
        <div class="section-header">
          <h2>Essentials</h2>
          <p>Useful villa amenities, packing reminders, island rules, and activity options from the house packet.</p>
        </div>
        <div class="amenity-grid">
          ${data.amenities.map((block) => amenityCard(block.title, block.items)).join("")}
        </div>
        <div class="split-layout" style="margin-top: 16px;">
          ${noteCard("Pack this", data.packing.summary, data.packing.items)}
          ${noteCard("Island stewardship", data.stewardship.summary, data.stewardship.items, true)}
        </div>
      </div>
    </section>
  `;
}

function renderFooter(data) {
  return `
    <footer class="site-footer">
      <div class="footer-inner">
        <strong>${escapeHtml(data.meta.title)}</strong>
        <span>${escapeHtml(data.meta.footer)}</span>
      </div>
    </footer>
  `;
}

function homeBaseCard(data) {
  return `
    <article class="info-card">
      <span class="label">Home base</span>
      <strong>${escapeHtml(data.meta.houseName)}</strong>
      <p>${escapeHtml(data.meta.address)}</p>
      ${data.villa.profile ? `
        <div class="detail-buttons">
          ${detailButton(data.villa.profile, { villaDetail: true })}
        </div>
      ` : ""}
    </article>
  `;
}

function infoCard(label, title, body) {
  return `
    <article class="info-card">
      <span class="label">${escapeHtml(label)}</span>
      <strong>${escapeHtml(title)}</strong>
      <p>${escapeHtml(body)}</p>
    </article>
  `;
}

function detailButton(detail, options = {}) {
  const thumbnail = detailImages(detail)[0];
  const dataAttributes = options.villaDetail
    ? "data-villa-detail"
    : `data-day-index="${options.dayIndex}" data-detail-index="${options.detailIndex}"`;

  return `
    <button class="detail-button${thumbnail ? " has-photo" : ""}" type="button" ${dataAttributes} aria-label="${escapeHtml(detail.buttonLabel || "Details")}">
      ${thumbnail ? `<img src="${escapeHtml(thumbnail.src)}" alt="">` : ""}
      <span>${escapeHtml(detail.buttonLabel || "Details")}</span>
    </button>
  `;
}

function statCard(value, label) {
  return `
    <div class="hero-stat">
      <strong>${escapeHtml(String(value))}</strong>
      <span>${escapeHtml(label)}</span>
    </div>
  `;
}

function flightCountdownCard(days) {
  const countdownValue = days > 0 ? days : days === 0 ? "Today" : "Now";
  const countdownLabel = days > 0 ? "days until takeoff" : days === 0 ? "takeoff day" : "island time";

  return `
    <div class="hero-stat flight-countdown">
      <div>
        <strong>${escapeHtml(String(countdownValue))}</strong>
        <span>${escapeHtml(countdownLabel)}</span>
      </div>
      <div class="flight-scene is-loading" data-flight-scene aria-hidden="true">
        <canvas class="flight-canvas"></canvas>
        <div class="flight-fallback">
          <div class="flight-path"></div>
          <div class="flight-plane"><span></span></div>
          <div class="flight-island">
            <span class="island-sun"></span>
            <span class="island-palm"></span>
            <span class="island-sand"></span>
          </div>
        </div>
      </div>
    </div>
  `;
}

async function initFlightScenes() {
  const scenes = [...document.querySelectorAll("[data-flight-scene]")];
  if (!scenes.length) {
    return;
  }

  try {
    const THREE = await loadThree();
    scenes.forEach((scene) => initFlightScene(scene, THREE));
  } catch (error) {
    scenes.forEach((scene) => scene.classList.add("has-fallback"));
  }
}

function loadThree() {
  if (!threeModulePromise) {
    threeModulePromise = import(THREE_URL);
  }
  return threeModulePromise;
}

function initFlightScene(container, THREE) {
  const canvas = container.querySelector("canvas");
  if (!canvas) {
    return;
  }

  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
  camera.position.set(0, 2.2, 8.5);
  camera.lookAt(0, 0.15, 0);

  const ambient = new THREE.HemisphereLight(0xffffff, 0x006a78, 1.8);
  scene.add(ambient);
  const sunLight = new THREE.DirectionalLight(0xfff0b8, 2.8);
  sunLight.position.set(3, 5, 5);
  scene.add(sunLight);

  const water = new THREE.Mesh(
    new THREE.CylinderGeometry(3.1, 3.35, 0.18, 64),
    new THREE.MeshStandardMaterial({ color: 0x44d5de, roughness: 0.3, metalness: 0.05 })
  );
  water.position.set(1.3, -1.1, -0.6);
  water.scale.set(1.22, 0.24, 0.62);
  scene.add(water);

  const island = new THREE.Mesh(
    new THREE.CylinderGeometry(1.25, 1.55, 0.34, 48),
    new THREE.MeshStandardMaterial({ color: 0xffdc8a, roughness: 0.82 })
  );
  island.position.set(2.1, -0.72, -0.52);
  island.scale.set(1.05, 1, 0.56);
  scene.add(island);

  const sun = new THREE.Mesh(
    new THREE.SphereGeometry(0.36, 32, 16),
    new THREE.MeshStandardMaterial({ color: 0xf6b247, emissive: 0xf6a23a, emissiveIntensity: 0.9 })
  );
  sun.position.set(2.55, 1.78, -1.1);
  scene.add(sun);

  const palm = buildPalm(THREE);
  palm.position.set(1.68, -0.54, -0.16);
  palm.rotation.z = -0.2;
  scene.add(palm);

  const plane = buildPlane(THREE);
  scene.add(plane);

  const wake = new THREE.Mesh(
    new THREE.TorusGeometry(1.15, 0.012, 8, 80, Math.PI * 1.15),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.54 })
  );
  wake.position.set(-0.45, -0.12, -1.9);
  wake.rotation.set(1.2, 0, -0.18);
  scene.add(wake);

  const resize = () => {
    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  resize();

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let frameId = null;
  const start = performance.now();
  const animate = (time) => {
    const progress = reduceMotion ? 0.68 : ((time - start) / 5200) % 1;
    const eased = progress < 0.74 ? easeInOut(progress / 0.74) : 0;
    const fade = progress < 0.74 ? 1 : 1 - Math.min((progress - 0.74) / 0.08, 1);
    const resetFade = progress > 0.9 ? Math.min((progress - 0.9) / 0.1, 1) : 0;
    const visible = progress < 0.82 ? fade : resetFade;

    plane.position.set(-3.2 + eased * 4.9, 0.6 - eased * 0.42 + Math.sin(time / 220) * 0.05, 0.9 - eased * 0.95);
    plane.rotation.set(0.05 + Math.sin(time / 420) * 0.025, -0.45 + eased * 0.32, -0.08 + Math.sin(time / 360) * 0.035);
    plane.scale.setScalar(0.85 + eased * 0.26);
    plane.traverse((part) => {
      if (part.material?.transparent) {
        part.material.opacity = visible;
      }
    });
    plane.visible = visible > 0.02;
    palm.rotation.z = -0.2 + Math.sin(time / 840) * 0.035;
    water.rotation.y += reduceMotion ? 0 : 0.002;
    renderer.render(scene, camera);
    if (!reduceMotion) {
      frameId = requestAnimationFrame(animate);
    }
  };

  animate(start);
  window.addEventListener("resize", resize);
  container.classList.remove("is-loading");
  container.classList.add("has-three-scene");

  container.cleanupFlightScene = () => {
    if (frameId) {
      cancelAnimationFrame(frameId);
    }
    window.removeEventListener("resize", resize);
    renderer.dispose();
  };
}

function buildPlane(THREE) {
  const plane = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: 0xf7fbff, roughness: 0.32, transparent: true });
  const blue = new THREE.MeshStandardMaterial({ color: 0x177f96, roughness: 0.38, side: THREE.DoubleSide, transparent: true });
  const coral = new THREE.MeshStandardMaterial({ color: 0xe35f45, roughness: 0.42, side: THREE.DoubleSide, transparent: true });
  const dark = new THREE.MeshStandardMaterial({ color: 0x15343a, roughness: 0.46, transparent: true });
  const glass = new THREE.MeshStandardMaterial({ color: 0x78dce8, roughness: 0.18, metalness: 0.12, transparent: true, opacity: 0.86 });

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 1.72, 12, 32), white);
  body.rotation.z = Math.PI / 2;
  body.scale.set(1, 0.92, 0.92);
  plane.add(body);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.165, 32, 16), white);
  nose.position.x = 1.02;
  nose.scale.set(1.22, 0.86, 0.86);
  plane.add(nose);

  const tailCone = new THREE.Mesh(new THREE.ConeGeometry(0.145, 0.28, 28), white);
  tailCone.position.x = -1.02;
  tailCone.rotation.z = Math.PI / 2;
  tailCone.scale.set(1, 0.85, 0.85);
  plane.add(tailCone);

  const bellyStripe = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.032, 0.03), blue);
  bellyStripe.position.set(-0.02, -0.07, 0.158);
  plane.add(bellyStripe);

  plane.add(buildMainWing(THREE, 1, coral));
  plane.add(buildMainWing(THREE, -1, coral));
  plane.add(buildVerticalTail(THREE, blue));
  plane.add(buildStabilizer(THREE, 1, blue));
  plane.add(buildStabilizer(THREE, -1, blue));

  const leftEngine = buildEngine(THREE, white, dark);
  leftEngine.position.set(0.28, -0.13, 0.48);
  plane.add(leftEngine);

  const rightEngine = buildEngine(THREE, white, dark);
  rightEngine.position.set(0.28, -0.13, -0.48);
  plane.add(rightEngine);

  const cockpit = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.065, 0.19), glass);
  cockpit.position.set(0.9, 0.13, 0);
  cockpit.rotation.z = -0.13;
  plane.add(cockpit);

  const windowGroup = new THREE.Group();
  for (let index = 0; index < 8; index += 1) {
    const windowDot = new THREE.Mesh(new THREE.SphereGeometry(0.024, 16, 8), glass);
    windowDot.position.set(0.58 - index * 0.16, 0.13, 0.155);
    windowGroup.add(windowDot);
  }
  plane.add(windowGroup);

  return plane;
}

function buildMainWing(THREE, side, material) {
  return buildThickSurface(
    THREE,
    [
      [0.44, -0.02, side * 0.13],
      [0.14, -0.02, side * 1.08],
      [-0.48, -0.02, side * 0.95],
      [-0.28, -0.02, side * 0.13]
    ],
    "y",
    0.028,
    material
  );
}

function buildVerticalTail(THREE, material) {
  return buildThickSurface(
    THREE,
    [
      [-0.78, 0.08, 0],
      [-0.73, 0.62, 0],
      [-1.06, 0.5, 0],
      [-1.0, 0.1, 0]
    ],
    "z",
    0.028,
    material
  );
}

function buildStabilizer(THREE, side, material) {
  return buildThickSurface(
    THREE,
    [
      [-0.72, 0.05, side * 0.11],
      [-0.88, 0.05, side * 0.5],
      [-1.18, 0.05, side * 0.43],
      [-1.02, 0.05, side * 0.11]
    ],
    "y",
    0.022,
    material
  );
}

function buildThickSurface(THREE, points, thicknessAxis, thickness, material) {
  const front = points.map((point) => offsetPoint(point, thicknessAxis, thickness));
  const back = points.map((point) => offsetPoint(point, thicknessAxis, -thickness));
  const vertices = new Float32Array([...front, ...back].flat());
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(vertices, 3));
  geometry.setIndex([
    0, 1, 2, 0, 2, 3,
    6, 5, 4, 7, 6, 4,
    0, 4, 5, 0, 5, 1,
    1, 5, 6, 1, 6, 2,
    2, 6, 7, 2, 7, 3,
    3, 7, 4, 3, 4, 0
  ]);
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, material);
}

function offsetPoint(point, axis, amount) {
  const next = [...point];
  const axisIndex = axis === "x" ? 0 : axis === "y" ? 1 : 2;
  next[axisIndex] += amount;
  return next;
}

function buildEngine(THREE, shellMaterial, intakeMaterial) {
  const engine = new THREE.Group();
  const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.18, 24), shellMaterial);
  shell.rotation.z = Math.PI / 2;
  engine.add(shell);

  const intake = new THREE.Mesh(new THREE.CylinderGeometry(0.057, 0.057, 0.012, 24), intakeMaterial);
  intake.position.x = 0.095;
  intake.rotation.z = Math.PI / 2;
  engine.add(intake);

  return engine;
}

function buildPalm(THREE) {
  const palm = new THREE.Group();
  const trunkMaterial = new THREE.MeshStandardMaterial({ color: 0x9a6738, roughness: 0.75 });
  const leafMaterial = new THREE.MeshStandardMaterial({ color: 0x32835e, roughness: 0.68 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 0.78, 12), trunkMaterial);
  trunk.position.y = 0.32;
  trunk.rotation.z = 0.15;
  palm.add(trunk);

  for (let index = 0; index < 6; index += 1) {
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.58, 16), leafMaterial);
    leaf.position.set(0.02, 0.75, 0);
    leaf.rotation.z = (Math.PI * 2 * index) / 6;
    leaf.rotation.x = 1.1;
    leaf.scale.set(1.2, 0.46, 1);
    palm.add(leaf);
  }

  return palm;
}

function easeInOut(value) {
  return value < 0.5 ? 2 * value * value : 1 - Math.pow(-2 * value + 2, 2) / 2;
}

function tripDateLabel(data) {
  if (/\d{4}/.test(data.meta.dateRange)) {
    return data.meta.dateRange;
  }
  const year = data.meta.startDate.split("-")[0];
  return `${data.meta.dateRange}, ${year}`;
}

function noteCard(title, summary, items, highlight = false) {
  return `
    <article class="note-card${highlight ? " highlight" : ""}">
      <h3>${escapeHtml(title)}</h3>
      <p>${escapeHtml(summary)}</p>
      <ul class="plain-list">
        ${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}
      </ul>
    </article>
  `;
}

function amenityCard(title, items) {
  return `
    <article class="amenity-card">
      <span class="label">Villa amenities</span>
      <h3>${escapeHtml(title)}</h3>
      <ul class="mini-list">
        ${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}
      </ul>
    </article>
  `;
}

function renderModal() {
  return `
    <div class="modal-layer" id="detailModal" hidden>
      <div class="modal-backdrop" data-close-modal></div>
      <section class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
        <button class="modal-close" type="button" data-close-modal aria-label="Close details">x</button>
        <div class="modal-image-wrap" id="modalImageWrap" hidden></div>
        <p class="eyebrow" id="modalEyebrow"></p>
        <h2 id="modalTitle"></h2>
        <p id="modalSummary"></p>
        <ul class="plain-list" id="modalBullets"></ul>
        <div class="modal-actions" id="modalActions"></div>
      </section>
    </div>
  `;
}

function bindTripInteractions() {
  app.querySelectorAll(".detail-button[data-day-index]").forEach((button) => {
    button.addEventListener("click", () => {
      openDetail(Number(button.dataset.dayIndex), Number(button.dataset.detailIndex));
    });
  });

  app.querySelectorAll("[data-villa-detail]").forEach((button) => {
    button.addEventListener("click", () => {
      openDetailPanel(activeTripData?.villa?.profile);
    });
  });

  app.querySelectorAll("[data-close-modal]").forEach((control) => {
    control.addEventListener("click", closeModal);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeModal();
    }
  });
}

function openDetail(dayIndex, detailIndex) {
  const detail = activeTripData?.agenda?.[dayIndex]?.details?.[detailIndex];
  openDetailPanel(detail);
}

function openDetailPanel(detail) {
  const modal = document.querySelector("#detailModal");
  if (!detail || !modal) {
    return;
  }

  document.querySelector("#modalEyebrow").textContent = detail.eyebrow || detail.slot || "Details";
  document.querySelector("#modalTitle").textContent = detail.title;
  document.querySelector("#modalSummary").textContent = detail.summary;
  document.querySelector("#modalBullets").innerHTML = (detail.bullets || []).map((item) => `<li>${escapeHtml(item)}</li>`).join("");
  const imageWrap = document.querySelector("#modalImageWrap");
  const images = detailImages(detail);
  imageWrap.innerHTML = "";
  imageWrap.classList.toggle("is-gallery", images.length > 1);
  if (images.length) {
    imageWrap.innerHTML = images.map((image) => `
      <figure class="modal-photo">
        <img src="${escapeHtml(image.src)}" alt="${escapeHtml(image.alt || detail.title)}">
        ${image.caption ? `<figcaption>${escapeHtml(image.caption)}</figcaption>` : ""}
      </figure>
    `).join("");
    imageWrap.hidden = false;
  } else {
    imageWrap.hidden = true;
  }
  document.querySelector("#modalActions").innerHTML = `
    ${detail.sourceUrl ? `<a class="primary-link" href="${escapeHtml(detail.sourceUrl)}" target="_blank" rel="noreferrer">${escapeHtml(detail.sourceLabel || "Source")}</a>` : ""}
    ${detail.mapUrl ? `<a class="secondary-action" href="${escapeHtml(detail.mapUrl)}" target="_blank" rel="noreferrer">Open map</a>` : ""}
  `;
  modal.hidden = false;
  document.body.classList.add("modal-open");
  modal.querySelector(".modal-close").focus();
}

function detailImages(detail = {}) {
  if (Array.isArray(detail.images) && detail.images.length) {
    return detail.images
      .filter((image) => image.src)
      .map((image) => ({
        src: image.src,
        alt: image.alt || image.caption || detail.title,
        caption: image.caption
      }));
  }
  if (detail.image) {
    return [{ src: detail.image, alt: detail.imageAlt || detail.title }];
  }
  return [];
}

function closeModal() {
  const modal = document.querySelector("#detailModal");
  if (!modal || modal.hidden) {
    return;
  }
  modal.hidden = true;
  document.body.classList.remove("modal-open");
}

function daysUntil(dateString) {
  const today = new Date();
  const target = new Date(`${dateString}T00:00:00-04:00`);
  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.ceil((target - todayMidnight) / 86400000);
}

function mapUrl(address) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
