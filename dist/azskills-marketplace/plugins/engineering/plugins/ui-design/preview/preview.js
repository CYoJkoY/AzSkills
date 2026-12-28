const root = document.documentElement;
const theme = document.querySelector("#theme");
const preferredTheme = matchMedia("(prefers-color-scheme: dark)");
let chosenTheme;

function setTheme(dark) {
  root.dataset.theme = dark ? "dark" : "light";
  theme.setAttribute("aria-pressed", String(dark));
}

setTheme(preferredTheme.matches);
preferredTheme.addEventListener("change", (event) => {
  if (chosenTheme === undefined) setTheme(event.matches);
});
theme.addEventListener("click", () => {
  chosenTheme = root.dataset.theme !== "dark";
  setTheme(chosenTheme);
});

const examples = [...document.querySelectorAll(".switcher button")];
const guideLinks = [...document.querySelectorAll(".reading-layout nav a")];
const guideHeadings = guideLinks.map((link) => document.querySelector(link.getAttribute("href")));
function showExample(id) {
  for (const button of examples) {
    const active = button.getAttribute("aria-controls") === id;
    button.setAttribute("aria-pressed", String(active));
    document.getElementById(button.getAttribute("aria-controls")).hidden = !active;
  }
}
function showLocation() {
  const heading = guideHeadings.find((item) => `#${item.id}` === location.hash);
  showExample(heading || location.hash === "#guide" ? "guide" : "queue");
  if (heading) heading.scrollIntoView();
  updateGuidePosition();
}
for (const example of examples) {
  example.addEventListener("click", () => {
    const id = example.getAttribute("aria-controls");
    if (location.hash !== `#${id}`) history.pushState(null, "", `#${id}`);
    showExample(id);
    updateGuidePosition();
  });
}
document.querySelector(".skip-link").addEventListener("click", (event) => {
  event.preventDefault();
  document.querySelector("#main").focus();
});
window.addEventListener("hashchange", showLocation);
showLocation();
function updateGuidePosition() {
  if (document.querySelector("#guide").hidden) return;
  const threshold = innerHeight / 3;
  const reached = guideHeadings.filter((heading) => heading.getBoundingClientRect().top <= threshold);
  const atEnd = scrollY > 0 && scrollY + innerHeight >= root.scrollHeight - 2;
  const target = guideHeadings.find((heading) => `#${heading.id}` === location.hash);
  let current = reached.at(-1) ?? guideHeadings[0];
  if (root.scrollHeight <= innerHeight) {
    current = target ?? guideHeadings[0];
  } else if (atEnd) {
    current = target && target.getBoundingClientRect().top >= 0 ? target : guideHeadings.at(-1);
  }
  for (const link of guideLinks) {
    if (link.hash === `#${current.id}`) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  }
}
window.addEventListener("scroll", updateGuidePosition, { passive: true });
window.addEventListener("resize", updateGuidePosition);
for (const link of guideLinks) {
  link.addEventListener("click", () => {
    const heading = document.querySelector(link.hash);
    heading.focus({ preventScroll: true });
  });
}

const reports = {
  bridge: {
    reference: "Report 014 · Cedar Loop",
    note: "The first plank on the east approach lifts underfoot. Check its fixings before the next scheduled inspection.",
  },
  water: {
    reference: "Report 013 · Marsh Spur",
    note: "Water covers the path at the lower bend. Check whether the nearby drainage cut has cleared after the rain.",
  },
  marker: {
    reference: "Report 012 · Ridge Walk",
    note: "A new marker is in place where the ridge trail splits. Its arrow points toward the return loop.",
  },
};
const search = document.querySelector("#search");
const list = document.querySelector("#report-list");
const rows = [...list.querySelectorAll(".record")];
const detail = document.querySelector("#report-detail");
const title = document.querySelector("#detail-title");
const status = document.querySelector("#detail-status");
const result = document.querySelector("#review-result");
const review = document.querySelector("#review");
const reviewLabel = review.querySelector("[data-review-label]");
const narrow = matchMedia("(max-width: 47.99rem)");
const reviewed = new Set(["marker"]);
const workbench = document.querySelector(".workbench");
const filters = [...document.querySelectorAll("[data-filter]")];
const undo = document.querySelector("#undo-review");
let activeFilter = "all";
let lastReview;
let detailOpen = false;
let selected = rows[0];

function updateDetail() {
  const report = reports[selected.dataset.report];
  const done = reviewed.has(selected.dataset.report);
  document.querySelector("#detail-reference").textContent = report.reference;
  title.textContent = selected.querySelector("strong").textContent;
  document.querySelector("#detail-note").textContent = report.note;
  status.textContent = done ? "Reviewed" : "Needs review";
  status.toggleAttribute("data-reviewed", done);
  review.setAttribute("aria-disabled", String(done));
  reviewLabel.textContent = done ? "Reviewed" : "Mark reviewed";
}

function select(row) {
  selected.removeAttribute("aria-current");
  selected = row;
  selected.setAttribute("aria-current", "true");
  updateDetail();
}

function syncLayout() {
  workbench.toggleAttribute("data-detail", detailOpen && narrow.matches);
}

function filter() {
  const query = search.value.trim().toLowerCase();
  const matches = rows.filter((row) => {
    const title = row.querySelector("strong").textContent;
    const location = row.querySelector(".metadata").textContent;
    const done = reviewed.has(row.dataset.report);
    const statusMatches = activeFilter === "all" || (activeFilter === "reviewed" ? done : !done);
    const matched = statusMatches && `${title} ${location}`.toLowerCase().includes(query);
    row.parentElement.hidden = !matched;
    return matched;
  });
  document.querySelector("#result-count").textContent = `${matches.length} ${matches.length === 1 ? "report" : "reports"}`;
  document.querySelector("#no-results").hidden = matches.length > 0;
  const complete = activeFilter === "pending" && !query && reviewed.size === rows.length;
  document.querySelector("#empty-title").textContent = complete ? "All reports reviewed" : "No matching reports";
  document.querySelector("#empty-hint").textContent = complete ? "You’re ready for the next maintenance round." : "Try a trail name or report title, or change the status filter.";
  list.hidden = detail.hidden = matches.length === 0;
  if (matches.length && !matches.includes(selected)) select(matches[0]);
  if (!matches.length) {
    detailOpen = false;
    syncLayout();
  }
  document.querySelector("#queue-progress").textContent = `${rows.length - reviewed.size} pending · ${reviewed.size} reviewed`;
}

function setFilter(value) {
  activeFilter = value;
  for (const button of filters) button.setAttribute("aria-pressed", String(button.dataset.filter === value));
  filter();
}
for (const button of filters) button.addEventListener("click", () => setFilter(button.dataset.filter));

search.addEventListener("input", filter);
document.querySelector("#clear-search").addEventListener("click", () => {
  search.value = "";
  setFilter("all");
  search.focus();
});

for (const row of rows) {
  row.addEventListener("click", () => {
    select(row);
    detailOpen = narrow.matches;
    syncLayout();
    if (narrow.matches) {
      detail.scrollIntoView({ block: "start" });
      title.focus({ preventScroll: true });
    }
  });
}
document.querySelector("#back-to-reports").addEventListener("click", () => {
  detailOpen = false;
  syncLayout();
  selected.focus();
});
narrow.addEventListener("change", () => {
  detailOpen = narrow.matches && !detail.hidden && detail.contains(document.activeElement);
  syncLayout();
  if (narrow.matches && detailOpen) title.focus();
});

review.addEventListener("click", () => {
  const key = selected.dataset.report;
  if (reviewed.has(key)) return;
  lastReview = { row: selected, query: search.value, filter: activeFilter };
  reviewed.add(key);
  selected.querySelector(".record-status").textContent = "Reviewed";
  selected.querySelector(".record-status").setAttribute("data-reviewed", "");
  updateDetail();
  const reportName = title.textContent;
  undo.hidden = false;
  filter();
  result.textContent = `${reportName} marked reviewed.`;
  if (detail.hidden) undo.focus();
  else if (selected !== lastReview.row) title.focus();
});
undo.addEventListener("click", () => {
  if (!lastReview) return;
  reviewed.delete(lastReview.row.dataset.report);
  lastReview.row.querySelector(".record-status").textContent = "Needs review";
  lastReview.row.querySelector(".record-status").removeAttribute("data-reviewed");
  select(lastReview.row);
  search.value = lastReview.query;
  setFilter(lastReview.filter);
  lastReview = undefined;
  undo.hidden = true;
  result.textContent = `${title.textContent} returned to Needs review.`;
  if (narrow.matches && !detailOpen) selected.focus();
  else review.focus();
});
for (const row of rows) row.querySelector(".record-status").toggleAttribute("data-reviewed", reviewed.has(row.dataset.report));
filter();
