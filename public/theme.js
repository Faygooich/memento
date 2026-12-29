// До первой отрисовки, чтобы не мигала чужая тема. Отдельный файл — ради строгой CSP.
try {
  var theme = localStorage.getItem("theme");
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
} catch {
  /* хранилище недоступно — останется системная тема */
}
