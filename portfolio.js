const defaultUsername = "cmest";
const find = (id) => document.getElementById(id);
const dialog = find("setup");
const input = find("username");
const grid = find("project-grid");
const cardTemplates = find("repository-cards")?.content;
const initialTitle = document.title;
const initialContent = ["brand", "footer-name", "handle", "name", "bio", "about-copy", "location"]
  .map(find).filter(Boolean).map((element) => [element, element.innerHTML]);
const ownerContent = document.querySelectorAll("[data-owner-content]");
const github = find("github");
const initialGitHubHref = github.getAttribute("href");
const profileLinks = document.querySelectorAll("[data-profile-link]");
const paths = Array.from(profileLinks, (link) => new URL(link.href));
let activeUsername = defaultUsername;
const hosted = /^https?:/.test(location.href);
find("share-hint").hidden = !hosted;

function message(element, value) {
  element.textContent = value;
  element.hidden = !value;
}

function updateAddress(username) {
  updateProfileLinks(username);
  if (!hosted) return;
  const url = new URL(location.href);
  if (username === null) url.searchParams.delete("github");
  else url.searchParams.set("github", username);
  history.replaceState(null, "", url);
}

function updateProfileLinks(username) {
  profileLinks.forEach((link, index) => {
    const url = new URL(paths[index]);
    if (username !== null) url.searchParams.set("github", username);
    link.href = url.href;
  });
}

function repositoryCard(repo, index) {
  const card = cardTemplates.children[index % cardTemplates.children.length].cloneNode(true);
  const link = document.createElement("a");
  link.href = "https://github.com/" + repo.full_name.split("/").map(encodeURIComponent).join("/");
  link.textContent = repo.name;
  card.querySelector("h3").replaceChildren(link);
  card.querySelector(".tag").textContent = repo.language || "Repository";
  card.querySelector(".card-body p:last-child").textContent = repo.description || "View this project on GitHub.";
  return card;
}

function renderProfile(user, repos, repoError) {
  const name = user.name || user.login;
  const profileUrl = "https://github.com/" + encodeURIComponent(user.login);
  ownerContent.forEach((element) => { element.hidden = true; });
  document.title = grid ? "Projects · " + name : name + " · Portfolio";
  find("brand").textContent = user.login;
  find("footer-name").textContent = name;
  github.href = grid ? profileUrl + "?tab=repositories" : profileUrl;
  github.hidden = false;
  if (grid) {
    renderProjects(user, repos, repoError);
    return;
  }

  find("handle").textContent = "@" + user.login;
  find("name").textContent = name;
  const period = document.createElement("span");
  period.setAttribute("aria-hidden", "true");
  period.textContent = ".";
  if (!/[.!?]$/.test(name)) find("name").append(period);
  find("bio").textContent = user.bio || "A portfolio of public projects on GitHub.";
  find("about-copy").textContent = user.bio || "Find more about @" + user.login + " on GitHub.";
  find("location").textContent = user.location || "";
  find("location").hidden = !user.location;
}

function renderProjects(user, repos, repoError) {
  const recent = repos.filter((repo) => !repo.fork && !repo.archived && repo.name.toLowerCase() !== user.login.toLowerCase());
  message(find("project-label"), "Public repositories");
  if (recent.length) {
    grid.replaceChildren(...recent.map(repositoryCard));
  } else {
    const empty = document.createElement("p");
    empty.className = "status";
    empty.textContent = repoError ? "Repositories are temporarily unavailable. Use the GitHub repositories link to browse them." : "No active original public repositories to show.";
    grid.replaceChildren(empty);
  }
}

async function fetchGitHub(path, signal) {
  const response = await fetch("https://api.github.com" + path, { signal });
  if (response.status === 404) throw new Error("That GitHub profile could not be found.");
  if (response.status === 403 || response.status === 429) throw new Error("GitHub is limiting requests. Try again in a few minutes.");
  if (!response.ok) throw new Error("GitHub could not load this profile. Please try again.");
  return response.json();
}

let pending;
async function loadProfile(username, status, fromDialog = false) {
  if (!/^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i.test(username) || username.includes("--")) {
    message(status, "Enter a valid GitHub username.");
    return;
  }
  pending?.abort();
  const request = new AbortController();
  pending = request;
  const timer = setTimeout(() => request.abort("timeout"), 12000);
  message(status, "Loading @" + username + "…");
  const path = "/users/" + encodeURIComponent(username);
  try {
    const isOwner = username.toLowerCase() === defaultUsername;
    const profileRequest = isOwner ? Promise.resolve({ login: defaultUsername }) : fetchGitHub(path, request.signal);
    const repositoriesRequest = grid ? fetchGitHub(path + "/repos?sort=pushed&per_page=100", request.signal) : undefined;
    const [profile, repositories] = await Promise.allSettled([profileRequest, repositoriesRequest]);
    if (pending !== request) return;
    if (request.signal.aborted) throw new Error("GitHub took too long to respond. Please try again.");
    if (profile.status === "rejected") throw profile.reason;
    if (isOwner) {
      if (grid) renderProjects(profile.value, repositories.value ?? [], repositories.status === "rejected");
    } else {
      renderProfile(profile.value, repositories.value ?? [], repositories.status === "rejected");
    }
    activeUsername = profile.value.login;
    if (fromDialog) updateAddress(activeUsername);
    message(status, "");
    message(find("load-status"), "");
    if (fromDialog) dialog.close();
  } catch (error) {
    if (pending !== request) return;
    message(status, error instanceof TypeError ? "GitHub is unreachable. Check your connection and try again." : error.message);
  } finally {
    clearTimeout(timer);
    if (pending === request) pending = undefined;
  }
}

document.querySelector("[data-setup]").addEventListener("click", () => {
  input.value = activeUsername;
  message(find("form-status"), "");
  dialog.showModal();
  input.focus();
});
dialog.querySelector(".close").addEventListener("click", () => dialog.close());
find("profile-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const username = input.value.trim();
  if (username.toLowerCase() === defaultUsername) {
    restorePortfolio();
    return;
  }
  loadProfile(username, find("form-status"), true);
});

function showPortfolio() {
  pending?.abort();
  pending = undefined;
  activeUsername = defaultUsername;
  document.title = initialTitle;
  initialContent.forEach(([element, content]) => { element.innerHTML = content; });
  ownerContent.forEach((element) => { element.hidden = false; });
  github.href = initialGitHubHref;
  message(find("load-status"), "");
  if (grid) {
    message(find("project-label"), "");
    grid.replaceChildren();
    loadProfile(defaultUsername, find("load-status"));
  } else {
    find("location").hidden = false;
  }
}

function restorePortfolio() {
  showPortfolio();
  updateAddress(null);
  dialog.close();
}
find("restore").addEventListener("click", restorePortfolio);

const profileQuery = new URL(location.href).searchParams.get("github");
if (profileQuery && profileQuery.toLowerCase() !== defaultUsername) {
  updateProfileLinks(profileQuery);
  loadProfile(profileQuery, find("load-status"));
} else if (grid) {
  showPortfolio();
}

// Draw a torus knot as a projected wireframe sized to its container.
const art = find("hero-art");
const canvas = find("orbit");
const context = canvas?.getContext("2d");
function drawOrbit() {
  const width = art.clientWidth;
  const height = art.clientHeight;
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = width * pixelRatio;
  canvas.height = height * pixelRatio;
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  const scale = Math.min(width, height) * 0.222;
  const project = (angle, side) => {
    const radius = 1.12 + (.44 + .17 * Math.cos(side)) * Math.cos(3 * angle) + .09 * Math.sin(side);
    const x = radius * Math.cos(2 * angle);
    const y = radius * Math.sin(2 * angle);
    const z = (.44 + .17 * Math.cos(side)) * Math.sin(3 * angle) + .15 * Math.sin(side);
    const tiltY = y * .72 - z * .7;
    const depth = y * .7 + z * .72;
    const perspective = 1 + depth * .12;
    return [width / 2 + (x * .92 - tiltY * .38) * scale * perspective,
      height / 2 + (x * .38 + tiltY * .92) * scale * perspective, depth];
  };
  const segments = 200;
  const sides = 17;
  const points = Array.from({ length: segments }, (_, i) =>
    Array.from({ length: sides }, (_, j) => project(i / segments * 2 * Math.PI, j / sides * 2 * Math.PI)));
  const lines = points.flatMap((ring, i) => ring.flatMap((point, j) => {
    const lengthwise = [point, points[(i + 1) % segments][j]];
    if (i % 5) return [lengthwise];
    return [lengthwise, [point, ring[(j + 1) % sides]]];
  }));
  lines.sort((first, second) => first[0][2] - second[0][2]);
  context.lineWidth = .65;
  for (const [first, second] of lines) {
    const light = (first[2] + 1.5) / 3;
    context.strokeStyle = "rgba(" + Math.round(124 + light * 99) + ", " + Math.round(103 + light * 91) + ", 255, " + (.16 + light * .56) + ")";
    context.beginPath();
    context.moveTo(first[0], first[1]);
    context.lineTo(second[0], second[1]);
    context.stroke();
  }
}
if (context) new ResizeObserver(drawOrbit).observe(art);
