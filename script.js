const nav = document.querySelector("#site-nav");
const toggle = document.querySelector("[aria-controls='site-nav']");
const header = document.querySelector("header");
const links = [...nav.querySelectorAll("a")];
const sections = links.map(link => document.querySelector(link.hash));

function showMenu(open) {
  nav.classList.toggle("open", open);
  toggle.setAttribute("aria-expanded", String(open));
  toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
}

toggle.hidden = false;
document.documentElement.classList.add("js");
toggle.addEventListener("click", () => showMenu(!nav.classList.contains("open")));
document.addEventListener("click", event => {
  if (!toggle.contains(event.target)) showMenu(false);
});
document.addEventListener("focusin", event => {
  if (!toggle.contains(event.target) && !nav.contains(event.target)) showMenu(false);
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && nav.classList.contains("open")) {
    showMenu(false);
    toggle.focus();
  }
});
matchMedia("(max-width: 940px)").addEventListener("change", () => showMenu(false));

function highlightSection() {
  const threshold = header.offsetHeight + 90;
  let active = 0;
  sections.forEach((section, index) => {
    if (section.getBoundingClientRect().top <= threshold) active = index;
  });
  if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 3) {
    active = links.length - 1;
  }
  links.forEach((link, i) => {
    if (i === active) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  });
}
window.addEventListener("scroll", highlightSection, { passive: true });
window.addEventListener("resize", highlightSection);
highlightSection();
