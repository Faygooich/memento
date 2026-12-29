// До первой отрисовки, чтобы не мигала чужая тема. Отдельный файл — ради строгой CSP.
try {
  var theme = localStorage.getItem("theme");
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
} catch {
  /* хранилище недоступно — останется системная тема */
}

// Рамка окна у установленного приложения — цвета шапки, в том числе когда тема выбрана вручную.
(function () {
  var root = document.documentElement;
  var bars = document.querySelectorAll('meta[name="theme-color"]');
  var own = Array.from(bars, (bar) => bar.content);
  function paint() {
    var chosen = { light: own[0], dark: own[1] }[root.dataset.theme];
    bars.forEach((bar, i) => (bar.content = chosen || own[i]));
  }
  paint();
  new MutationObserver(paint).observe(root, { attributeFilter: ["data-theme"] });
})();
