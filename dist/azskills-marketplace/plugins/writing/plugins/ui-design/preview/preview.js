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
for (const example of examples) {
  example.addEventListener("click", () => {
    for (const button of examples) {
      button.setAttribute("aria-pressed", String(button === example));
      document.getElementById(button.getAttribute("aria-controls")).hidden = button !== example;
    }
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
const narrow = matchMedia("(max-width: 47.99rem)");
const reviewed = new Set(["marker"]);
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
}

function select(row) {
  selected.removeAttribute("aria-current");
  selected = row;
  selected.setAttribute("aria-current", "true");
  result.textContent = "";
  updateDetail();
}

function filter() {
  const query = search.value.trim().toLowerCase();
  const matches = rows.filter((row) => {
    const title = row.querySelector("strong").textContent;
    const location = row.querySelector(".metadata").textContent;
    const matched = `${title} ${location}`.toLowerCase().includes(query);
    row.parentElement.hidden = !matched;
    return matched;
  });
  document.querySelector("#result-count").textContent = `${matches.length} ${matches.length === 1 ? "report" : "reports"}`;
  document.querySelector("#no-results").hidden = matches.length > 0;
  list.hidden = detail.hidden = matches.length === 0;
  if (matches.length && !matches.includes(selected)) select(matches[0]);
}

search.addEventListener("input", filter);
document.querySelector("#clear-search").addEventListener("click", () => {
  search.value = "";
  filter();
  search.focus();
});

for (const row of rows) {
  row.addEventListener("click", () => {
    select(row);
    if (narrow.matches) title.focus();
  });
}
document.querySelector("#back-to-reports").addEventListener("click", () => selected.focus());

review.addEventListener("click", () => {
  const key = selected.dataset.report;
  if (reviewed.has(key)) return;
  reviewed.add(key);
  selected.querySelector(".record-status").textContent = "Reviewed";
  updateDetail();
  result.textContent = "Report marked reviewed.";
});
