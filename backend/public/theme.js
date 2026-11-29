const STORAGE_KEY = "proofreview-theme";

const control = document.createElement("label");
control.className = "theme-switch";

const input = document.createElement("input");
input.type = "checkbox";
input.setAttribute("role", "switch");
input.setAttribute("aria-label", "Pink theme");

const slider = document.createElement("span");
slider.className = "theme-switch-slider";
slider.setAttribute("aria-hidden", "true");

const label = document.createElement("span");
label.className = "theme-switch-label";
label.textContent = "Pink theme";
control.append(input, slider, label);

const header = document.querySelector(".top-inner");
if (header) header.append(control);
else document.querySelector(".theme-switch-row")?.append(control);

function applyTheme(pink) {
  document.body.dataset.theme = pink ? "pink" : "green";
  input.checked = pink;
  try { localStorage.setItem(STORAGE_KEY, pink ? "pink" : "green"); } catch { /* storage may be disabled */ }
}

let pink = false;
try { pink = localStorage.getItem(STORAGE_KEY) === "pink"; } catch { /* use the default theme */ }
applyTheme(pink);
input.addEventListener("change", () => applyTheme(input.checked));
