(function () {
  "use strict";

  const PAGE_SIZE = 200;

  const data = window.COURSES_DATA;
  const searchInput = document.getElementById("search");
  const clearBtn = document.getElementById("clearSearch");
  const brandLink = document.getElementById("brandLink");
  const categoryList = document.getElementById("categoryList");
  const mobileCategoryList = document.getElementById("mobileCategoryList");
  const mobileDetails = document.querySelector(".mobile-categories");
  const mobileSummary = document.getElementById("mobileSummary");
  const mobileSortDetails = document.querySelector(".mobile-sort");
  const mobileSortSummary = document.getElementById("mobileSortSummary");
  const resultsBlock = document.getElementById("resultsBlock");
  const resultsCount = document.getElementById("resultsCount");
  const resultsList = document.getElementById("results");
  const showMoreBtn = document.getElementById("showMore");
  const notFound = document.getElementById("notFound");
  const hint = document.getElementById("hint");
  const totalCount = document.getElementById("totalCount");

  if (!data || !Array.isArray(data.categories)) {
    hint.innerHTML =
      '<p>Не удалось загрузить данные. Убедитесь, что рядом с index.html лежит файл <b>data.js</b> (соберите его командой <code>python build_site_data.py</code>).</p>';
    return;
  }

  const nf = new Intl.NumberFormat("ru-RU");

  // Нормализация символов (как в поиске оригинального сайта):
  // визуально одинаковые кириллические и латинские буквы считаются одной.
  function normalize(str) {
    return str
      .replace(/[\u0421\u0441]/g, "c")
      .replace(/[\u041E\u043E]/g, "o")
      .replace(/[\u0041\u0061\u0410\u0430]/g, "a")
      .replace(/[\u0045\u0065\u0415\u0435\u0401\u0451]/g, "e")
      .replace(/[\u0048\u0068\u041D\u043D]/g, "h")
      .replace(/[\u004B\u006B\u041A\u043A]/g, "k")
      .replace(/[\u004D\u006D\u041C\u043C]/g, "m")
      .replace(/[\u0050\u0070\u0420\u0440]/g, "p")
      .replace(/[\u0054\u0074\u0422\u0442]/g, "t")
      .replace(/[\u0042\u0062\u0412\u0432]/g, "b")
      .replace(/[\u0058\u0078\u0425\u0445]/g, "x")
      .replace(/[\u0059\u0079\u0423\u0443]/g, "y")
      .toLowerCase();
  }

  // Подготовка данных: сортировка по алфавиту и предрасчёт нормализованных названий.
  const categories = data.categories.map(function (cat) {
    const titles = cat.titles.slice().sort(function (a, b) {
      return a.localeCompare(b, "ru");
    });
    return {
      name: cat.name,
      titles: titles,
      norm: titles.map(normalize),
    };
  });

  // Единый плоский список для поиска по всем категориям.
  const allTitles = [];
  const allNorm = [];
  categories.forEach(function (cat) {
    for (let i = 0; i < cat.titles.length; i++) {
      allTitles.push(cat.titles[i]);
      allNorm.push(cat.norm[i]);
    }
  });

  const totalCourses = allTitles.length;

  let activeCategory = -1; // -1 = все категории
  let currentMatches = [];
  let renderedCount = 0;
  let searchTimer = null;

  // Сортировка: по алфавиту (asc/desc) и по дате из названия (null/new/old).
  // Сортировки по популярности нет.
  const sortState = {
    alpha: "asc",
    date: null,
  };

  const yearCache = new Map();
  function extractYear(title) {
    let year = yearCache.get(title);
    if (year === undefined) {
      const m = title.match(/\((\d{4})\)/);
      year = m ? Number(m[1]) : 0;
      yearCache.set(title, year);
    }
    return year;
  }

  function sortMatches(list) {
    const alpha = sortState.alpha;
    const date = sortState.date;
    if (!date && alpha === "asc") return list; // уже отсортировано по алфавиту

    return list.slice().sort(function (a, b) {
      if (date) {
        const ya = extractYear(a);
        const yb = extractYear(b);
        if (ya !== yb) return date === "new" ? yb - ya : ya - yb;
      }
      if (alpha) {
        return alpha === "asc" ? a.localeCompare(b, "ru") : b.localeCompare(a, "ru");
      }
      return 0;
    });
  }

  function updateSortUI() {
    document.querySelectorAll(".sort-btn[data-alpha]").forEach(function (btn) {
      btn.classList.toggle("active", btn.dataset.alpha === sortState.alpha);
    });
    document.querySelectorAll(".sort-btn[data-date]").forEach(function (btn) {
      const value = sortState.date === null ? "none" : sortState.date;
      btn.classList.toggle("active", btn.dataset.date === value);
    });

    if (mobileSortSummary) {
      const alphaLabel = sortState.alpha === "asc" ? "А–Я" : "Я–А";
      const dateLabel =
        sortState.date === "new" ? ", новые" : sortState.date === "old" ? ", старые" : "";
      mobileSortSummary.textContent = "Сортировка: " + alphaLabel + dateLabel;
      mobileSortSummary.style.color = "var(--color-dark)";
    }
  }

  document.querySelectorAll(".sort-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      if (btn.dataset.alpha) {
        sortState.alpha = btn.dataset.alpha;
      } else if (btn.dataset.date) {
        sortState.date = btn.dataset.date === "none" ? null : btn.dataset.date;
      }
      if (mobileSortDetails && mobileSortDetails.contains(btn)) {
        mobileSortDetails.removeAttribute("open");
      }
      updateSortUI();
      updateResults();
      syncHash();
    });
  });

  // На мобильных одновременно открыт только один выпадающий список.
  if (mobileDetails && mobileSortDetails) {
    mobileDetails.addEventListener("toggle", function () {
      if (mobileDetails.open) mobileSortDetails.removeAttribute("open");
    });
    mobileSortDetails.addEventListener("toggle", function () {
      if (mobileSortDetails.open) mobileDetails.removeAttribute("open");
    });
  }

  /* ---------- Категории ---------- */

  function buildCategoryButtons(container) {
    container.textContent = "";

    function addItem(label, count, index) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "panel__item" + (index === -1 ? " panel__item--all" : "");
      btn.dataset.index = String(index);

      const name = document.createElement("span");
      name.className = "panel__item-name";
      name.textContent = label;

      const cnt = document.createElement("span");
      cnt.className = "panel__item-count";
      cnt.textContent = nf.format(count);

      btn.appendChild(name);
      btn.appendChild(cnt);
      btn.addEventListener("click", function () {
        selectCategory(index);
      });
      container.appendChild(btn);
    }

    addItem("Все категории", totalCourses, -1);
    categories.forEach(function (cat, i) {
      addItem(cat.name, cat.titles.length, i);
    });
  }

  buildCategoryButtons(categoryList);
  buildCategoryButtons(mobileCategoryList);

  function updateCategoryUI() {
    document.querySelectorAll(".panel__item").forEach(function (btn) {
      const idx = Number(btn.dataset.index);
      btn.classList.toggle("active", idx === activeCategory);
    });

    const label =
      activeCategory === -1 ? "Все категории" : categories[activeCategory].name;
    mobileSummary.textContent = "Категория: " + label;
    mobileSummary.style.color = activeCategory === -1 ? "" : "var(--color-dark)";
  }

  function selectCategory(index) {
    activeCategory = index;
    updateCategoryUI();
    searchInput.placeholder =
      index === -1 ? "Искать курсы" : "Искать в «" + categories[index].name + "»";
    if (mobileDetails) mobileDetails.removeAttribute("open");
    updateResults();
    syncHash();
  }

  /* ---------- Поиск и вывод результатов ---------- */

  function getTarget() {
    if (activeCategory === -1) {
      return { titles: allTitles, norm: allNorm };
    }
    return categories[activeCategory];
  }

  function updateResults() {
    const rawQuery = searchInput.value.trim().toLowerCase();
    const hasQuery = rawQuery.length > 0;

    clearBtn.classList.toggle("visible", searchInput.value.length > 0);

    // Ничего не выбрано и запрос пустой — показываем подсказку.
    if (activeCategory === -1 && !hasQuery) {
      currentMatches = [];
      resultsBlock.hidden = true;
      notFound.hidden = true;
      hint.hidden = false;
      return;
    }

    const target = getTarget();
    let matches;

    if (!hasQuery) {
      matches = target.titles;
    } else {
      const words = normalize(rawQuery).split(/\s+/).filter(Boolean);
      matches = [];
      const norm = target.norm;
      const titles = target.titles;
      for (let i = 0; i < norm.length; i++) {
        const n = norm[i];
        let ok = true;
        for (let w = 0; w < words.length; w++) {
          if (n.indexOf(words[w]) === -1) {
            ok = false;
            break;
          }
        }
        if (ok) matches.push(titles[i]);
      }
    }

    currentMatches = sortMatches(matches);
    hint.hidden = true;

    if (matches.length === 0) {
      resultsBlock.hidden = true;
      notFound.hidden = false;
      return;
    }

    notFound.hidden = true;
    resultsBlock.hidden = false;

    resultsCount.textContent =
      (activeCategory === -1 ? "" : categories[activeCategory].name + " — ") +
      "Найдено: " +
      nf.format(matches.length);

    resultsList.textContent = "";
    renderedCount = 0;
    renderNextChunk();
  }

  function renderNextChunk() {
    const end = Math.min(renderedCount + PAGE_SIZE, currentMatches.length);
    const fragment = document.createDocumentFragment();

    for (let i = renderedCount; i < end; i++) {
      const li = document.createElement("li");
      li.className = "course-row";
      li.textContent = currentMatches[i];
      fragment.appendChild(li);
    }

    resultsList.appendChild(fragment);
    renderedCount = end;

    const remaining = currentMatches.length - renderedCount;
    if (remaining > 0) {
      showMoreBtn.hidden = false;
      showMoreBtn.textContent = "Показать ещё (" + nf.format(remaining) + ")";
    } else {
      showMoreBtn.hidden = true;
    }
  }

  showMoreBtn.addEventListener("click", renderNextChunk);

  /* ---------- Обработчики поиска ---------- */

  searchInput.addEventListener("input", function () {
    clearBtn.classList.toggle("visible", searchInput.value.length > 0);
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () {
      updateResults();
      syncHash();
    }, 80);
  });

  searchInput.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && searchInput.value) {
      searchInput.value = "";
      clearBtn.classList.remove("visible");
      updateResults();
      syncHash();
    }
  });

  clearBtn.addEventListener("click", function () {
    searchInput.value = "";
    clearBtn.classList.remove("visible");
    updateResults();
    syncHash();
    searchInput.focus();
  });

  // Клик по логотипу — сброс к начальному состоянию (все категории, пустой поиск).
  if (brandLink) {
    brandLink.addEventListener("click", function (e) {
      e.preventDefault();
      searchInput.value = "";
      clearBtn.classList.remove("visible");
      activeCategory = -1;
      sortState.alpha = "asc";
      sortState.date = null;
      searchInput.placeholder = "Искать курсы";
      updateCategoryUI();
      updateSortUI();
      updateResults();
      syncHash();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  /* ---------- Сохранение состояния в адресной строке ---------- */

  function syncHash() {
    const params = new URLSearchParams();
    if (activeCategory !== -1) params.set("cat", categories[activeCategory].name);
    if (searchInput.value.trim()) params.set("q", searchInput.value.trim());
    if (sortState.alpha !== "asc") params.set("alpha", sortState.alpha);
    if (sortState.date) params.set("date", sortState.date);
    const hash = params.toString();
    try {
      history.replaceState(null, "", hash ? "#" + hash : location.pathname + location.search);
    } catch (e) {
      /* некоторые браузеры ограничивают replaceState на file:// — не критично */
    }
  }

  function restoreFromHash() {
    const raw = location.hash.replace(/^#/, "");
    if (!raw) return;
    const params = new URLSearchParams(raw);
    const cat = params.get("cat");
    const q = params.get("q");
    if (cat) {
      const idx = categories.findIndex(function (c) {
        return c.name === cat;
      });
      if (idx !== -1) {
        activeCategory = idx;
        updateCategoryUI();
        searchInput.placeholder = "Искать в «" + categories[idx].name + "»";
      }
    }
    if (q) {
      searchInput.value = q;
      clearBtn.classList.add("visible");
    }
    const alpha = params.get("alpha");
    if (alpha === "asc" || alpha === "desc") sortState.alpha = alpha;
    const date = params.get("date");
    if (date === "new" || date === "old") sortState.date = date;
  }

  /* ---------- Информация о данных ---------- */

  totalCount.textContent = "Всего курсов: " + nf.format(totalCourses);

  /* ---------- Старт ---------- */

  restoreFromHash();
  updateCategoryUI();
  updateSortUI();
  updateResults();
})();
