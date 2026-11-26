document.addEventListener("DOMContentLoaded", () => {
  // Page fade-in
  setTimeout(() => {
    document.body.classList.add("loaded");
  }, 60);

  // Mobile menu toggle
  const menuToggle = document.getElementById("menuToggle");
  const nav = document.getElementById("mainNav");

  if (menuToggle && nav) {
    menuToggle.addEventListener("click", () => {
      nav.classList.toggle("open");
    });
  }
});