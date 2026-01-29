import { LoadingSpinner, EmptyState } from './ui/components.js';

const THEMEALDB_BASE = "https://www.themealdb.com/api/json/v1/1";
const NUTRIPLAN_BASE = "https://nutriplan-api.vercel.app/api";

const LS_FOODLOG_KEY = "nutriplan_foodlog_v1";
const LS_TARGETS_KEY = "nutriplan_targets_v1";
const LS_USDA_KEY = "nutriplan_usda_key_v1";

const state = {
  meals: [],
  categories: [],
  areas: [],
  selectedCategory: null,
  selectedArea: null,
  searchQuery: "",
  currentMeal: null,
  currentMealNutrition: null,
  products: [],
  productCategories: [],
  selectedProductCategory: null,
  selectedNutriScore: "",
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

function escapeHtml(str = "") {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function todayISO() {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function formatHumanDate(date = new Date()) {
  return date.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
}

function showToast(title, text, icon = "success") {
  if (window.Swal) {
    Swal.fire({
      title,
      text,
      icon,
      timer: 2000,
      showConfirmButton: false,
      position: "center",
      background: "#fff",
      backdrop: `rgba(0,0,0,0.4)`
    });
  } else {
    alert(`${title}\n${text}`);
  }
}

function showError(title, text) {
  if (window.Swal) {
    Swal.fire({ title, text, icon: "error" });
  } else {
    alert(`${title}\n${text}`);
  }
}

function setLoading(isLoading, message = "Loading...") {
  const overlay = $("#app-loading-overlay");
  if (!overlay) return;
  if (isLoading) {
    overlay.style.display = "flex";
    overlay.style.opacity = "1";
    const p = overlay.querySelector("p");
    if (p) p.textContent = message;
  } else {
    overlay.style.opacity = "0";
    window.setTimeout(() => {
      overlay.style.display = "none";
    }, 350);
  }
}

async function fetchJSON(url, { headers = {}, timeoutMs = 15000 } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers, signal: ctrl.signal });
    const text = await res.text();
    let data = null;
    if (text) {
      try { data = JSON.parse(text); } catch { data = text; }
    }
    if (!res.ok) {
      const msg = (data && data.message) ? data.message : `Request failed (${res.status})`;
      throw new Error(msg);
    }
    return data;
  } finally {
    clearTimeout(t);
  }
}

function parseRoute() {
  const hash = window.location.hash || "#/home";
  const clean = hash.replace(/^#/, "");
  const parts = clean.split("/").filter(Boolean);
  const route = parts[0] || "home";
  const param = parts[1] || null;
  return { route, param };
}

function navigateTo(path) {
  window.location.hash = `#${path}`;
}

function applyNavActive(route) {
  const links = $$(".nav-link");
  const map = { home: 0, meal: 0, scanner: 1, foodlog: 2 };
  const idx = map[route] ?? 0;
  links.forEach((a, i) => {
    if (i === idx) {
      a.classList.add("bg-emerald-50", "text-emerald-700");
      a.classList.remove("text-gray-600");
      const span = a.querySelector("span");
      if (span) span.classList.add("font-semibold");
    } else {
      a.classList.remove("bg-emerald-50", "text-emerald-700");
      a.classList.add("text-gray-600");
      const span = a.querySelector("span");
      if (span) span.classList.remove("font-semibold");
    }
  });
}

function showSection(sectionId) {
  const homeParts = ["#search-filters-section", "#meal-categories-section", "#all-recipes-section"];
  const mealDetails = $("#meal-details");
  const products = $("#products-section");
  const foodlog = $("#foodlog-section");

  const showEl = (el, show) => { if (!el) return; el.style.display = show ? "" : "none"; };

  homeParts.forEach(sel => showEl($(sel), false));
  showEl(mealDetails, false);
  showEl(products, false);
  showEl(foodlog, false);

  if (sectionId === "home") {
    homeParts.forEach(sel => showEl($(sel), true));
    setHeader("Meals & Recipes", "Discover delicious and nutritious recipes tailored for you");
  } else if (sectionId === "meal") {
    showEl(mealDetails, true);
    setHeader("Meal Details", "Cook smarter and track your nutrition");
  } else if (sectionId === "scanner") {
    showEl(products, true);
    setHeader("Product Scanner", "Search packaged products and log them easily");
  } else if (sectionId === "foodlog") {
    showEl(foodlog, true);
    setHeader("Food Log", "Track and monitor your daily nutrition intake");
  }
}

function setHeader(title, subtitle) {
  const h1 = $("#header h1");
  const p = $("#header p");
  if (h1) h1.textContent = title;
  if (p) p.textContent = subtitle;
}

async function router() {
  const { route, param } = parseRoute();
  applyNavActive(route);
  if (route === "home") {
    showSection("home");
    if (!state.meals.length) {
      await loadHomeInitial();
    } else {
      renderMeals();
    }
  } else if (route === "meal") {
    showSection("meal");
    if (!param) {
      navigateTo("/home");
      return;
    }
    await loadMealDetails(param);
  } else if (route === "scanner") {
    showSection("scanner");
    if (!state.productCategories.length) {
      await loadProductCategories();
    }
    if (!state.products.length) {
      const first = state.productCategories[0];
      if (first) await loadProductsByCategory(first);
    }
  } else if (route === "foodlog") {
    showSection("foodlog");
    renderFoodLog();
  } else {
    navigateTo("/home");
  }
}

async function loadHomeInitial() {
  setLoading(true, "Loading recipes...");
  try {
    await Promise.all([loadMealCategories(), loadMealAreas()]);
    let meals = [];
    try {
      const data = await fetchJSON(`${THEMEALDB_BASE}/search.php?s=`);
      meals = (data && data.meals) ? data.meals.slice(0, 25) : [];
    } catch {
      meals = [];
    }
    if (!meals.length) {
      state.selectedCategory = "Chicken";
      const data = await fetchJSON(`${THEMEALDB_BASE}/filter.php?c=${encodeURIComponent(state.selectedCategory)}`);
      meals = (data && data.meals) ? data.meals.slice(0, 25) : [];
    }
    state.meals = meals.map(m => normalizeMeal(m));
    state.selectedArea = null;
    state.searchQuery = "";
    $("#search-input") && ($("#search-input").value = "");
    renderMeals();
  } catch (err) {
    console.error(err);
    showError("Meals Error", err?.message || "Failed to load meals.");
  } finally {
    setLoading(false);
  }
}

function normalizeMeal(meal) {
  return {
    id: meal.idMeal,
    name: meal.strMeal,
    thumb: meal.strMealThumb,
    category: meal.strCategory || state.selectedCategory || null,
    area: meal.strArea || state.selectedArea || null,
    tags: meal.strTags || "",
  };
}

async function loadMealCategories() {
  const grid = $("#categories-grid");
  if (!grid) return;
  try {
    const data = await fetchJSON(`${THEMEALDB_BASE}/categories.php`);
    const categories = (data && data.categories) ? data.categories : [];
    state.categories = categories.map(c => ({
      name: c.strCategory,
      thumb: c.strCategoryThumb,
      description: c.strCategoryDescription,
    }));
    renderMealCategories();
  } catch (err) {
    console.error(err);
  }
}

function renderMealCategories() {
  const grid = $("#categories-grid");
  if (!grid) return;
  const cats = state.categories.slice(0, 12);
  if (!cats.length) return;

  const mealTypeStyles = {
    'beef': { bg: 'bg-red-100', iconBg: 'bg-red-500', icon: 'fa-drumstick-bite' },
    'chicken': { bg: 'bg-orange-100', iconBg: 'bg-orange-500', icon: 'fa-bowl-food' },
    'dessert': { bg: 'bg-purple-100', iconBg: 'bg-pink-500', icon: 'fa-cake-candles' },
    'lamb': { bg: 'bg-orange-100', iconBg: 'bg-orange-500', icon: 'fa-bowl-food' },
    'miscellaneous': { bg: 'bg-red-100', iconBg: 'bg-red-500', icon: 'fa-drumstick-bite' },
    'pasta': { bg: 'bg-yellow-100', iconBg: 'bg-yellow-500', icon: 'fa-plate-wheat' },
    'pork': { bg: 'bg-red-100', iconBg: 'bg-red-600', icon: 'fa-drumstick-bite' },
    'seafood': { bg: 'bg-blue-100', iconBg: 'bg-blue-500', icon: 'fa-fish' },
    'side': { bg: 'bg-green-100', iconBg: 'bg-emerald-500', icon: 'fa-leaf' },
    'starter': { bg: 'bg-red-100', iconBg: 'bg-red-600', icon: 'fa-drumstick-bite' },
    'vegan': { bg: 'bg-emerald-100', iconBg: 'bg-green-500', icon: 'fa-leaf' },
    'vegetarian': { bg: 'bg-lime-100', iconBg: 'bg-lime-500', icon: 'fa-carrot' },
    'breakfast': { bg: 'bg-amber-100', iconBg: 'bg-sky-500', icon: 'fa-egg' },
    'goat': { bg: 'bg-gray-100', iconBg: 'bg-stone-500', icon: 'fa-drumstick-bite' }
  };

  const defaultStyle = { bg: 'bg-gray-50', iconBg: 'bg-gray-400', icon: 'fa-utensils' };

  grid.innerHTML = cats.map(c => {
    const name = c.name.toLowerCase();
    const style = mealTypeStyles[name] || defaultStyle;

    return `
      <div class="category-card ${style.bg} rounded-xl p-3 hover:shadow-md cursor-pointer transition-all group"
           data-category="${escapeHtml(c.name)}"
           title="${escapeHtml(c.name)}">
        <div class="flex items-center gap-3">
          <div class="text-white w-10 h-10 ${style.iconBg} rounded-lg flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform shadow-sm">
            <i class="fa-solid ${style.icon}"></i>
          </div>
          <div>
            <h3 class="text-sm font-bold text-gray-900 line-clamp-1">${escapeHtml(c.name)}</h3>
          </div>
        </div>
      </div>
    `;
  }).join("");

  $$(".category-card", grid).forEach(card => {
    card.addEventListener("click", async () => {
      const category = card.getAttribute("data-category");
      if (!category) return;
      state.selectedCategory = category;
      state.selectedArea = null;
      await loadMealsByCategory(category);
    });
  });
}

async function loadMealAreas() {
  const section = $("#search-filters-section");
  if (!section) return;
  try {
    const data = await fetchJSON(`${THEMEALDB_BASE}/list.php?a=list`);
    const areas = (data && data.meals) ? data.meals.map(x => x.strArea).filter(Boolean) : [];
    state.areas = areas;
    renderAreaChips();
  } catch (err) {
    console.error(err);
  }
}

function renderAreaChips() {
  const section = $("#search-filters-section");
  if (!section) return;
  const chipsRow = section.querySelector(".flex.items-center.gap-3.overflow-x-auto");
  if (!chipsRow) return;

  const topAreas = ["Egyptian", "Italian", "American", "Mexican", "Indian", "Japanese", "French", "Chinese"];
  const areas = topAreas.filter(a => state.areas.includes(a));
  const selectedArea = state.selectedArea;

  chipsRow.innerHTML = `
    <button class="area-chip px-4 py-2 rounded-full font-medium text-sm whitespace-nowrap transition-all ${!selectedArea ? "bg-emerald-600 text-white hover:bg-emerald-700" : "bg-gray-100 text-gray-700 hover:bg-gray-200"}"
            data-area="">
      All Recipes
    </button>
    ${areas.map(a => `
      <button class="area-chip px-4 py-2 rounded-full font-medium text-sm whitespace-nowrap transition-all ${selectedArea === a ? "bg-emerald-600 text-white hover:bg-emerald-700" : "bg-gray-100 text-gray-700 hover:bg-gray-200"}"
              data-area="${escapeHtml(a)}">
        ${escapeHtml(a)}
      </button>
    `).join("")}
  `;

  $$(".area-chip", chipsRow).forEach(btn => {
    btn.addEventListener("click", async () => {
      const area = btn.getAttribute("data-area") || "";
      state.selectedArea = area || null;
      state.selectedCategory = null;
      if (!area) {
        await loadHomeInitial();
      } else {
        await loadMealsByArea(area);
      }
    });
  });
}

async function loadMealsByCategory(category) {
  setLoading(true, `Loading ${category} meals...`);
  try {
    const data = await fetchJSON(`${THEMEALDB_BASE}/filter.php?c=${encodeURIComponent(category)}`);
    const meals = (data && data.meals) ? data.meals.slice(0, 25) : [];
    state.meals = meals.map(m => normalizeMeal(m));
    state.searchQuery = "";
    $("#search-input") && ($("#search-input").value = "");
    renderMeals();
    showToast("Filter Applied", `Category: ${category}`);
  } catch (err) {
    console.error(err);
    showError("Category Error", err?.message || "Failed to load category meals.");
  } finally {
    setLoading(false);
  }
}

async function loadMealsByArea(area) {
  setLoading(true, `Loading ${area} meals...`);
  try {
    const data = await fetchJSON(`${THEMEALDB_BASE}/filter.php?a=${encodeURIComponent(area)}`);
    const meals = (data && data.meals) ? data.meals.slice(0, 25) : [];
    state.meals = meals.map(m => normalizeMeal(m));
    state.searchQuery = "";
    $("#search-input") && ($("#search-input").value = "");
    renderMeals();
    showToast("Filter Applied", `Area: ${area}`);
  } catch (err) {
    console.error(err);
    showError("Area Error", err?.message || "Failed to load area meals.");
  } finally {
    setLoading(false);
  }
}

function renderMeals() {
  const grid = $("#recipes-grid");
  const count = $("#recipes-count");
  if (!grid) return;

  let meals = state.meals || [];
  const q = (state.searchQuery || "").trim().toLowerCase();
  if (q) {
    meals = meals.filter(m => (m.name || "").toLowerCase().includes(q));
  }

  if (count) {
    count.textContent = `Showing ${meals.length} recipes`;
  }

  if (!meals.length) {
    grid.innerHTML = EmptyState(
      "No recipes found",
      "Try another search or filter",
      "fa-utensils"
    );
    return;
  }

  grid.innerHTML = meals.map(m => mealCardHTML(m)).join("");

  $$(".recipe-card", grid).forEach(card => {
    card.addEventListener("click", () => {
      const id = card.getAttribute("data-meal-id");
      if (id) navigateTo(`/meal/${id}`);
    });
  });
}

function mealCardHTML(m) {
  const category = m.category || "Recipe";
  const area = m.area || (state.selectedArea || "");
  return `
    <div class="recipe-card bg-white rounded-xl overflow-hidden shadow-sm hover:shadow-lg transition-all cursor-pointer group"
         data-meal-id="${escapeHtml(m.id)}">
      <div class="relative h-48 overflow-hidden">
        <img class="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
             src="${escapeHtml(m.thumb)}"
             alt="${escapeHtml(m.name)}"
             loading="lazy" />
        <div class="absolute bottom-3 left-3 flex gap-2">
          <span class="px-2 py-1 bg-white/90 backdrop-blur-sm text-xs font-semibold rounded-full text-gray-700">
            ${escapeHtml(category)}
          </span>
          ${area ? `
            <span class="px-2 py-1 bg-emerald-500 text-xs font-semibold rounded-full text-white">
              ${escapeHtml(area)}
            </span>` : ""}
        </div>
      </div>
      <div class="p-4">
        <h3 class="text-base font-bold text-gray-900 mb-1 group-hover:text-emerald-600 transition-colors line-clamp-1">
          ${escapeHtml(m.name)}
        </h3>
        <p class="text-xs text-gray-600 mb-3 line-clamp-2">
          Delicious recipe to try!
        </p>
        <div class="flex items-center justify-between text-xs">
          <span class="font-semibold text-gray-900">
            <i class="fa-solid fa-utensils text-emerald-600 mr-1"></i>
            ${escapeHtml(category)}
          </span>
          ${area ? `
          <span class="font-semibold text-gray-500">
            <i class="fa-solid fa-globe text-blue-500 mr-1"></i>
            ${escapeHtml(area)}
          </span>` : `<span></span>`}
        </div>
      </div>
    </div>
  `;
}

async function loadMealDetails(mealId) {
  setLoading(true, "Loading meal details...");
  try {
    const data = await fetchJSON(`${THEMEALDB_BASE}/lookup.php?i=${encodeURIComponent(mealId)}`);
    const meal = data && data.meals && data.meals[0] ? data.meals[0] : null;
    if (!meal) throw new Error("Meal not found.");

    state.currentMeal = meal;
    state.currentMealNutrition = await getMealNutritionEstimate(meal);

    renderMealDetails(meal, state.currentMealNutrition);
  } catch (err) {
    console.error(err);
    showError("Meal Details Error", err?.message || "Failed to load meal details.");
    navigateTo("/home");
  } finally {
    setLoading(false);
  }
}

function extractIngredients(meal) {
  const items = [];
  for (let i = 1; i <= 20; i++) {
    const ing = meal[`strIngredient${i}`];
    const meas = meal[`strMeasure${i}`];
    if (ing && ing.trim()) {
      items.push({ ingredient: ing.trim(), measure: (meas || "").trim() });
    }
  }
  return items;
}

function youtubeToEmbed(url) {
  if (!url) return "";
  try {
    const u = new URL(url);
    let id = u.searchParams.get("v");
    if (!id && u.hostname.includes("youtu.be")) {
      id = u.pathname.replace("/", "");
    }
    return id ? `https://www.youtube.com/embed/${id}` : url;
  } catch {
    return url;
  }
}

async function getMealNutritionEstimate(meal) {
  const ingredientsCount = extractIngredients(meal).length || 8;
  const baseCalories = 320;
  const calories = Math.round(baseCalories + ingredientsCount * 55);

  const protein = Math.round(18 + ingredientsCount * 2.1);
  const carbs = Math.round(30 + ingredientsCount * 4.2);
  const fat = Math.round(10 + ingredientsCount * 1.4);

  return { calories, protein, carbs, fat, note: "Estimated (no nutrition endpoint provided)" };
}

function renderMealDetails(meal, nutrition) {
  const section = $("#meal-details");
  if (!section) return;

  const heroImg = section.querySelector(".relative.h-80 img");
  if (heroImg) {
    heroImg.src = meal.strMealThumb || "";
    heroImg.alt = meal.strMeal || "Meal";
  }

  const chips = section.querySelector(".absolute.bottom-0 .flex.items-center.gap-3");
  if (chips) {
    const cat = meal.strCategory || "Meal";
    const area = meal.strArea || "";
    const tags = (meal.strTags || "").split(",").map(t => t.trim()).filter(Boolean).slice(0, 1);
    chips.innerHTML = `
      <span class="px-3 py-1 bg-emerald-500 text-white text-sm font-semibold rounded-full">${escapeHtml(cat)}</span>
      ${area ? `<span class="px-3 py-1 bg-blue-500 text-white text-sm font-semibold rounded-full">${escapeHtml(area)}</span>` : ""}
      ${tags[0] ? `<span class="px-3 py-1 bg-purple-500 text-white text-sm font-semibold rounded-full">${escapeHtml(tags[0])}</span>` : ""}
    `;
  }

  const title = section.querySelector("h1");
  if (title) title.textContent = meal.strMeal || "Meal";

  const servingsEl = $("#hero-servings");
  const calsEl = $("#hero-calories");
  const servings = 4;
  if (servingsEl) servingsEl.textContent = `${servings} servings`;
  if (calsEl) calsEl.textContent = `${nutrition.calories} kcal/serving`;

  const logBtn = $("#log-meal-btn");
  if (logBtn) logBtn.setAttribute("data-meal-id", meal.idMeal);

  const ingredientsCard = Array.from(section.querySelectorAll(".bg-white.rounded-2xl.shadow-lg.p-6"))
    .find(card => card.textContent.includes("Ingredients"));
  if (ingredientsCard) {
    const listWrap = ingredientsCard.querySelector(".grid.grid-cols-1");
    const countSpan = ingredientsCard.querySelector("h2 span");
    const items = extractIngredients(meal);
    if (countSpan) countSpan.textContent = `${items.length} items`;
    if (listWrap) {
      listWrap.innerHTML = items.map(it => `
        <div class="flex items-center gap-3 p-3 bg-gray-50 rounded-xl hover:bg-emerald-50 transition-colors">
          <input type="checkbox" class="ingredient-checkbox w-5 h-5 text-emerald-600 rounded focus:ring-emerald-500" />
          <div class="flex-1">
            <p class="font-semibold text-gray-900 text-sm">${escapeHtml(it.ingredient)}</p>
            ${it.measure ? `<p class="text-xs text-gray-500">${escapeHtml(it.measure)}</p>` : ""}
          </div>
        </div>
      `).join("");
    }
  }

  const instrCard = Array.from(section.querySelectorAll(".bg-white.rounded-2xl.shadow-lg.p-6"))
    .find(card => card.textContent.includes("Instructions"));
  if (instrCard) {
    const p = instrCard.querySelector("p");
    if (p) p.textContent = meal.strInstructions || "No instructions found.";
  }

  const videoCard = Array.from(section.querySelectorAll(".bg-white.rounded-2xl.shadow-lg.p-6"))
    .find(card => card.textContent.includes("Video Tutorial"));
  if (videoCard) {
    const iframe = videoCard.querySelector("iframe");
    const embed = youtubeToEmbed(meal.strYoutube);
    if (embed && iframe) {
      iframe.src = embed;
      videoCard.style.display = "";
    } else {
      videoCard.style.display = "none";
    }
  }

  const nf = $("#nutrition-facts-container");
  if (nf) {
    nf.innerHTML = `
      <p class="text-sm text-gray-500 mb-4">${escapeHtml(nutrition.note || "Per serving")}</p>

      <div class="text-center py-4 mb-4 bg-linear-to-br from-emerald-50 to-teal-50 rounded-xl">
        <p class="text-sm text-gray-600">Calories per serving</p>
        <p class="text-4xl font-bold text-emerald-600">${nutrition.calories}</p>
        <p class="text-xs text-gray-500 mt-1">Macro totals per serving</p>
      </div>

      <div class="space-y-4">
        ${macroRow("Protein", nutrition.protein, "g", 100)}
        ${macroRow("Carbs", nutrition.carbs, "g", 300)}
        ${macroRow("Fat", nutrition.fat, "g", 80)}
      </div>
    `;
  }
}

function macroRow(label, value, unit, target) {
  const pct = Math.max(0, Math.min(100, Math.round((value / target) * 100)));
  const dotClass = label === "Protein" ? "bg-emerald-500" : (label === "Carbs" ? "bg-blue-500" : "bg-purple-500");
  const barClass = label === "Protein" ? "bg-emerald-500" : (label === "Carbs" ? "bg-blue-500" : "bg-purple-500");
  return `
    <div class="flex items-center justify-between">
      <div class="flex items-center gap-2">
        <div class="w-3 h-3 rounded-full ${dotClass}"></div>
        <span class="text-gray-700">${label}</span>
      </div>
      <span class="font-bold text-gray-900">${value}${unit}</span>
    </div>
    <div class="w-full bg-gray-100 rounded-full h-2">
      <div class="${barClass} h-2 rounded-full" style="width: ${pct}%"></div>
    </div>
  `;
}

function getTargets() {
  const defaults = { calories: 2000, protein: 50, carbs: 250, fat: 65 };
  try {
    const raw = localStorage.getItem(LS_TARGETS_KEY);
    if (!raw) return defaults;
    const obj = JSON.parse(raw);
    return { ...defaults, ...obj };
  } catch {
    return defaults;
  }
}

function getFoodLogItems() {
  try {
    const raw = localStorage.getItem(LS_FOODLOG_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function saveFoodLogItems(items) {
  localStorage.setItem(LS_FOODLOG_KEY, JSON.stringify(items));
}

function addToFoodLog(item) {
  const items = getFoodLogItems();
  items.push(item);
  saveFoodLogItems(items);
  showToast("Added to Log!", `${item.name} has been added to your food log for today.`, "success");
}

function removeFromFoodLog(logId) {
  if (window.Swal) {
    Swal.fire({
      title: "Remove item?",
      text: "Are you sure you want to remove this item from your log?",
      icon: "question",
      showCancelButton: true,
      confirmButtonText: "Yes, remove it",
      confirmButtonColor: "#ef4444",
      cancelButtonColor: "#6b7280",
    }).then(res => {
      if (res.isConfirmed) {
        const items = getFoodLogItems().filter(x => x.logId !== logId);
        saveFoodLogItems(items);
        renderFoodLog();
        showToast("Removed", "Item removed from log");
      }
    });
  } else {
    if (confirm("Remove this item?")) {
      const items = getFoodLogItems().filter(x => x.logId !== logId);
      saveFoodLogItems(items);
      renderFoodLog();
    }
  }
}

function clearTodayFoodLog() {
  const date = todayISO();
  const items = getFoodLogItems().filter(x => x.date !== date);
  saveFoodLogItems(items);
  renderFoodLog();
  showToast("Cleared", "Today's food log cleared");
}

function renderFoodLog() {
  const section = $("#foodlog-section");
  if (!section) return;

  const targets = getTargets();
  const today = todayISO();
  const allItems = getFoodLogItems();
  const todayItems = allItems.filter(x => x.date === today);

  const totals = todayItems.reduce((acc, it) => {
    acc.calories += Number(it.macros?.calories || 0);
    acc.protein += Number(it.macros?.protein || 0);
    acc.carbs += Number(it.macros?.carbs || 0);
    acc.fat += Number(it.macros?.fat || 0);
    return acc;
  }, { calories: 0, protein: 0, carbs: 0, fat: 0 });

  const calPct = Math.min(100, Math.round((totals.calories / targets.calories) * 100));
  const protPct = Math.min(100, Math.round((totals.protein / targets.protein) * 100));
  const carbsPct = Math.min(100, Math.round((totals.carbs / targets.carbs) * 100));
  const fatPct = Math.min(100, Math.round((totals.fat / targets.fat) * 100));

  const getColor = (current, target) => {
    if (current > target) return { bar: "bg-red-500", text: "text-red-500" };
    return { bar: "bg-emerald-500", text: "text-emerald-600" };
  };
  const calColor = getColor(totals.calories, targets.calories);
  const protColor = { bar: "bg-blue-500", text: "text-blue-500" };
  const carbsColor = { bar: "bg-amber-500", text: "text-amber-500" };
  const fatColor = totals.fat > targets.fat ? { bar: "bg-red-500", text: "text-red-500" } : { bar: "bg-purple-500", text: "text-purple-500" };

  const weekDays = getWeekDays();
  const weekData = weekDays.map(day => {
    const dayItems = allItems.filter(x => x.date === day.iso);
    const dayCalories = dayItems.reduce((sum, it) => sum + Number(it.macros?.calories || 0), 0);
    const itemCount = dayItems.length;
    return { ...day, calories: dayCalories, itemCount };
  });

  const weekTotalCalories = weekData.reduce((sum, d) => sum + d.calories, 0);
  const weekTotalItems = weekData.reduce((sum, d) => sum + d.itemCount, 0);
  const weekAvg = Math.round(weekTotalCalories / 7);
  const daysOnGoal = weekData.filter(d => d.calories > 0 && d.calories <= targets.calories).length;

  const container = section.querySelector(".max-w-7xl");
  if (!container) return;

  container.innerHTML = `
    <div id="foodlog-today-section" class="bg-white rounded-2xl p-6 mb-6 shadow-sm">
      <h3 class="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
        <i class="fa-solid fa-fire text-orange-500"></i>
        Today's Nutrition
      </h3>

      <div class="grid grid-cols-4 gap-4 mb-6">
        <div class="space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-sm font-medium text-gray-700">Calories</span>
            <span class="text-sm font-semibold ${calColor.text}">${calPct}%</span>
          </div>
          <div class="w-full bg-gray-200 rounded-full h-2">
            <div class="${calColor.bar} h-2 rounded-full transition-all duration-500" style="width: ${calPct}%"></div>
          </div>
          <div class="flex items-center justify-between text-xs">
            <span class="font-semibold ${calColor.text}">${Math.round(totals.calories)} kcal</span>
            <span class="text-gray-400">/ ${targets.calories} kcal</span>
          </div>
        </div>

        <div class="space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-sm font-medium text-gray-700">Protein</span>
            <span class="text-sm font-semibold ${protColor.text}">${protPct}%</span>
          </div>
          <div class="w-full bg-gray-200 rounded-full h-2">
            <div class="${protColor.bar} h-2 rounded-full transition-all duration-500" style="width: ${protPct}%"></div>
          </div>
          <div class="flex items-center justify-between text-xs">
            <span class="font-semibold ${protColor.text}">${Math.round(totals.protein)} g</span>
            <span class="text-gray-400">/ ${targets.protein} g</span>
          </div>
        </div>

        <div class="space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-sm font-medium text-gray-700">Carbs</span>
            <span class="text-sm font-semibold ${carbsColor.text}">${carbsPct}%</span>
          </div>
          <div class="w-full bg-gray-200 rounded-full h-2">
            <div class="${carbsColor.bar} h-2 rounded-full transition-all duration-500" style="width: ${carbsPct}%"></div>
          </div>
          <div class="flex items-center justify-between text-xs">
            <span class="font-semibold ${carbsColor.text}">${Math.round(totals.carbs)} g</span>
            <span class="text-gray-400">/ ${targets.carbs} g</span>
          </div>
        </div>

        <div class="space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-sm font-medium text-gray-700">Fat</span>
            <span class="text-sm font-semibold ${fatColor.text}">${fatPct}%</span>
          </div>
          <div class="w-full bg-gray-200 rounded-full h-2">
            <div class="${fatColor.bar} h-2 rounded-full transition-all duration-500" style="width: ${fatPct}%"></div>
          </div>
          <div class="flex items-center justify-between text-xs">
            <span class="font-semibold ${fatColor.text}">${Math.round(totals.fat)} g</span>
            <span class="text-gray-400">/ ${targets.fat} g</span>
          </div>
        </div>
      </div>

      <div class="border-t border-gray-100 pt-4">
        <div class="flex items-center justify-between mb-4">
          <h4 class="text-sm font-semibold text-gray-700">
            Logged Items (${todayItems.length})
          </h4>
          ${todayItems.length > 0 ? `
            <button id="clear-foodlog" class="text-red-500 hover:text-red-600 text-sm font-medium flex items-center gap-1">
              <i class="fa-solid fa-trash-can"></i>
              Clear All
            </button>
          ` : ''}
        </div>

        <div id="logged-items-list" class="space-y-3">
          ${todayItems.length === 0 ? `
            <div class="text-center py-8 text-gray-500">
              <i class="fa-solid fa-utensils text-4xl mb-3 text-gray-300"></i>
              <p class="font-medium">No meals logged today</p>
              <p class="text-sm">Add meals from the Meals page or scan products</p>
            </div>
          ` : todayItems.map(it => `
            <div class="flex items-center gap-4 p-3 bg-gray-50 rounded-xl hover:bg-gray-100 transition-colors">
              <img src="${escapeHtml(it.image || 'https://via.placeholder.com/64')}" alt="${escapeHtml(it.name)}" class="w-14 h-14 rounded-lg object-cover" />
              <div class="flex-1">
                <h5 class="font-semibold text-gray-900">${escapeHtml(it.name)}</h5>
                <p class="text-xs text-gray-500">1 serving • <span class="text-blue-500">${escapeHtml(it.type === 'product' ? 'Product' : 'Recipe')}</span></p>
                <p class="text-xs text-gray-400">${formatTime(it.logId)}</p>
              </div>
              <div class="text-right">
                <p class="text-xl font-bold ${it.macros.calories > 500 ? 'text-red-500' : 'text-emerald-600'}">${Math.round(it.macros.calories)}</p>
                <p class="text-xs text-gray-400">kcal</p>
              </div>
              <div class="flex items-center gap-3 text-xs text-gray-500">
                <span><span class="font-medium text-blue-600">${Math.round(it.macros.protein)}g</span> P</span>
                <span><span class="font-medium text-amber-600">${Math.round(it.macros.carbs)}g</span> C</span>
                <span><span class="font-medium text-purple-600">${Math.round(it.macros.fat)}g</span> F</span>
              </div>
              <button class="remove-log p-2 text-gray-400 hover:text-red-500 transition-colors" data-log-id="${escapeHtml(it.logId)}">
                <i class="fa-solid fa-trash-can"></i>
              </button>
            </div>
          `).join('')}
        </div>
      </div>
    </div>

    <div class="bg-white rounded-2xl p-6 mb-6 shadow-sm">
      <h3 class="text-lg font-bold text-gray-900 mb-6 flex items-center gap-2">
        <i class="fa-solid fa-calendar-week text-indigo-500"></i>
        Weekly Overview
      </h3>

      <div id="weekly-calendar" class="grid grid-cols-7 gap-3 mb-2">
        ${weekData.map(day => {
          const isToday = day.iso === today;
          const hasData = day.calories > 0;
          return `
            <div class="text-center p-3 rounded-xl ${isToday ? 'bg-emerald-50 border-2 border-emerald-200' : 'bg-gray-50'}">
              <p class="text-xs ${day.dayName === 'Fri' ? 'text-red-500' : 'text-gray-400'} mb-1">${day.dayName}</p>
              <p class="text-lg font-bold text-gray-900">${day.dayNum}</p>
              <p class="text-xl font-bold ${hasData ? (isToday ? 'text-emerald-600' : 'text-gray-700') : 'text-gray-300'} mt-2">${hasData ? day.calories : 0}</p>
              <p class="text-xs ${hasData && isToday ? 'text-emerald-500' : 'text-gray-400'}">kcal</p>
              ${hasData ? `<p class="text-xs ${isToday ? 'text-emerald-500' : 'text-gray-400'} mt-1">${day.itemCount} items</p>` : ''}
            </div>
          `;
        }).join('')}
      </div>
    </div>

    <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
      <div class="bg-white rounded-xl p-5 shadow-sm flex items-center gap-4">
        <div class="w-12 h-12 rounded-xl bg-gradient-to-br from-emerald-400 to-teal-500 flex items-center justify-center">
          <i class="fa-solid fa-chart-line text-white text-lg"></i>
        </div>
        <div>
          <p class="text-sm text-gray-500">Weekly Average</p>
          <p class="text-2xl font-bold text-gray-900">${weekAvg} kcal</p>
        </div>
      </div>

      <div class="bg-white rounded-xl p-5 shadow-sm flex items-center gap-4">
        <div class="w-12 h-12 rounded-xl bg-gradient-to-br from-blue-400 to-indigo-500 flex items-center justify-center">
          <i class="fa-solid fa-utensils text-white text-lg"></i>
        </div>
        <div>
          <p class="text-sm text-gray-500">Total Items This Week</p>
          <p class="text-2xl font-bold text-gray-900">${weekTotalItems} items</p>
        </div>
      </div>

      <div class="bg-white rounded-xl p-5 shadow-sm flex items-center gap-4">
        <div class="w-12 h-12 rounded-xl bg-gradient-to-br from-orange-400 to-red-500 flex items-center justify-center">
          <i class="fa-solid fa-bullseye text-white text-lg"></i>
        </div>
        <div>
          <p class="text-sm text-gray-500">Days On Goal</p>
          <p class="text-2xl font-bold text-gray-900">${daysOnGoal} / 7</p>
        </div>
      </div>
    </div>
  `;

  const clearBtn = $("#clear-foodlog");
  if (clearBtn) {
    clearBtn.addEventListener("click", clearTodayFoodLog);
  }

  $$(".remove-log").forEach(btn => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-log-id");
      if (id) removeFromFoodLog(id);
    });
  });
}

function getWeekDays() {
  const days = [];
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const now = new Date();
  const dayOfWeek = now.getDay();
  const startOfWeek = new Date(now);
  startOfWeek.setDate(now.getDate() - dayOfWeek);

  for (let i = 0; i < 7; i++) {
    const d = new Date(startOfWeek);
    d.setDate(startOfWeek.getDate() + i);
    const iso = d.toISOString().slice(0, 10);
    days.push({
      iso,
      dayName: dayNames[d.getDay()],
      dayNum: d.getDate()
    });
  }
  return days;
}

function formatTime(logId) {
  try {
    const timestamp = parseInt(logId);
    if (isNaN(timestamp)) return '';
    const date = new Date(timestamp);
    return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', hour12: true });
  } catch {
    return '';
  }
}

function renderWeeklyChart() {
  const el = $("#weekly-chart");
  if (!el || !window.Plotly) return;

  const items = getFoodLogItems();
  const days = [];
  const dayLabels = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const iso = d.toISOString().slice(0, 10);
    days.push(iso);
    dayLabels.push(d.toLocaleDateString(undefined, { weekday: "short" }));
  }

  const cals = days.map(iso => items
    .filter(x => x.date === iso)
    .reduce((sum, x) => sum + Number(x.macros?.calories || 0), 0)
  );

  const data = [{ x: dayLabels, y: cals, type: "bar" }];
  const layout = {
    title: "Weekly Calories",
    margin: { t: 40, r: 20, b: 30, l: 40 },
    height: 260,
  };

  Plotly.newPlot(el, data, layout, { displayModeBar: false, responsive: true });
}

const FALLBACK_CATEGORIES = [
  'snacks',
  'beverages',
  'dairy',
  'cereals',
  'fruits',
  'vegetables',
  'breads',
  'meats',
  'desserts',
  'chocolates',
  'biscuits',
  'pasta'
];

async function loadProductCategories() {
  setLoading(true, "Loading product categories...");
  try {
    const data = await fetchJSON(`${NUTRIPLAN_BASE}/products/categories`);
    let cats = [];
    if (Array.isArray(data)) cats = data;
    else if (data && Array.isArray(data.categories)) cats = data.categories;
    else if (data && Array.isArray(data.data)) cats = data.data;

    state.productCategories = cats
      .map(c => (typeof c === "string" ? c : (c.slug || c.name || c.category || "")))
      .filter(Boolean);

    if (!state.productCategories.length) {
      state.productCategories = [...FALLBACK_CATEGORIES];
    }

    renderProductCategories();
  } catch (err) {
    state.productCategories = [...FALLBACK_CATEGORIES];
    renderProductCategories();
  } finally {
    setLoading(false);
  }
}

function renderProductCategories() {
  const wrap = $("#product-categories");
  if (!wrap) return;

  const cats = state.productCategories.slice(0, 12);
  if (!cats.length) {
    wrap.innerHTML = `<p class="text-sm text-gray-500">No categories available.</p>`;
    return;
  }

  const categoryStyles = {
    'breakfast cereals': { bg: 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200', icon: 'fa-bowl-rice' },
    'breakfast': { bg: 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200', icon: 'fa-bowl-rice' },
    'cereals': { bg: 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200', icon: 'fa-bowl-rice' },
    'beverages': { bg: 'bg-blue-100 text-blue-700 hover:bg-blue-200', icon: 'fa-glass-water' },
    'drinks': { bg: 'bg-blue-100 text-blue-700 hover:bg-blue-200', icon: 'fa-glass-water' },
    'snacks': { bg: 'bg-teal-100 text-teal-700 hover:bg-teal-200', icon: 'fa-cookie' },
    'dairy products': { bg: 'bg-cyan-100 text-cyan-700 hover:bg-cyan-200', icon: 'fa-cheese' },
    'dairy': { bg: 'bg-cyan-100 text-cyan-700 hover:bg-cyan-200', icon: 'fa-cheese' },
    'fruits': { bg: 'bg-orange-100 text-orange-700 hover:bg-orange-200', icon: 'fa-apple-whole' },
    'vegetables': { bg: 'bg-green-100 text-green-700 hover:bg-green-200', icon: 'fa-carrot' },
    'breads': { bg: 'bg-amber-100 text-amber-700 hover:bg-amber-200', icon: 'fa-bread-slice' },
    'bread': { bg: 'bg-amber-100 text-amber-700 hover:bg-amber-200', icon: 'fa-bread-slice' },
    'bakery': { bg: 'bg-amber-100 text-amber-700 hover:bg-amber-200', icon: 'fa-bread-slice' },
    'meats': { bg: 'bg-red-100 text-red-700 hover:bg-red-200', icon: 'fa-drumstick-bite' },
    'meat': { bg: 'bg-red-100 text-red-700 hover:bg-red-200', icon: 'fa-drumstick-bite' },
    'desserts': { bg: 'bg-pink-100 text-pink-700 hover:bg-pink-200', icon: 'fa-ice-cream' },
    'sweets': { bg: 'bg-pink-100 text-pink-700 hover:bg-pink-200', icon: 'fa-candy-cane' },
    'chocolates': { bg: 'bg-amber-100 text-amber-900 hover:bg-amber-200', icon: 'fa-cookie-bite' },
    'seafood': { bg: 'bg-blue-100 text-blue-800 hover:bg-blue-200', icon: 'fa-fish' },
    'pasta': { bg: 'bg-yellow-100 text-yellow-700 hover:bg-yellow-200', icon: 'fa-plate-wheat' },
    'sauces': { bg: 'bg-rose-100 text-rose-700 hover:bg-rose-200', icon: 'fa-jar' },
    'frozen': { bg: 'bg-sky-100 text-sky-700 hover:bg-sky-200', icon: 'fa-snowflake' },
    'canned': { bg: 'bg-slate-100 text-slate-700 hover:bg-slate-200', icon: 'fa-box' },
  };

  const defaultStyle = { bg: 'bg-gray-100 text-gray-700 hover:bg-gray-200', icon: 'fa-layer-group' };

  const getStyle = (catName) => {
    const lowerName = catName.toLowerCase();
    for (const [key, style] of Object.entries(categoryStyles)) {
      if (lowerName.includes(key) || key.includes(lowerName)) {
        return style;
      }
    }
    return defaultStyle;
  };

  wrap.innerHTML = cats.map(c => {
    const style = getStyle(c);
    const displayName = c.charAt(0).toUpperCase() + c.slice(1);
    const isSelected = state.selectedProductCategory === c;

    return `
      <button class="product-category-btn px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-all ${style.bg} ${isSelected ? 'ring-2 ring-gray-900 ring-offset-1' : ''}"
              data-category="${escapeHtml(c)}">
        <i class="fa-solid ${style.icon} mr-1.5"></i>${escapeHtml(displayName)}
      </button>
    `;
  }).join("");

  $$(".product-category-btn", wrap).forEach(btn => {
    btn.addEventListener("click", async () => {
      const cat = btn.getAttribute("data-category");
      if (!cat) return;
      state.selectedProductCategory = cat;
      renderProductCategories();
      await loadProductsByCategory(cat);
    });
  });
}

async function loadProductsByCategory(categorySlug) {
  setLoading(true, `Loading products: ${categorySlug}...`);
  try {
    const data = await fetchJSON(`${NUTRIPLAN_BASE}/products/category/${encodeURIComponent(categorySlug)}`);
    let products = [];
    if (Array.isArray(data)) products = data;
    else if (data && Array.isArray(data.products)) products = data.products;
    else if (data && Array.isArray(data.data)) products = data.data;
    else if (data && data.results && Array.isArray(data.results)) products = data.results;

    state.products = products.map(normalizeProduct).filter(Boolean);
    renderProducts();
  } catch (err) {
    state.products = [];
    renderProducts();
  } finally {
    setLoading(false);
  }
}

async function searchProductsByName(query, page = 1, limit = 24) {
  setLoading(true, `Searching for "${query}"...`);
  try {
    const url = `${NUTRIPLAN_BASE}/products/search?q=${encodeURIComponent(query)}&page=${page}&limit=${limit}`;
    const data = await fetchJSON(url);

    let products = [];
    if (Array.isArray(data)) products = data;
    else if (data && Array.isArray(data.products)) products = data.products;
    else if (data && Array.isArray(data.data)) products = data.data;

    state.products = products.map(normalizeProduct).filter(Boolean);
    state.selectedProductCategory = null;
    renderProductCategories();
    renderProducts();

    if (state.products.length > 0) {
      showToast("Search Results", `Found ${state.products.length} products for "${query}"`);
    }
  } catch (err) {
    showError("Search Error", err?.message || "Failed to search products.");
    state.products = [];
    renderProducts();
  } finally {
    setLoading(false);
  }
}

async function lookupProductByBarcode(barcode) {
  setLoading(true, "Looking up barcode...");
  try {
    const data = await fetchJSON(`${NUTRIPLAN_BASE}/products/barcode/${encodeURIComponent(barcode)}`);
    const product = normalizeProduct(data?.product || data?.data || data);
    console.log(`Extracted product for barcode "${barcode}":`, product);
    state.products = product ? [product] : [];
    renderProducts();
  } catch (err) {
    showError("Barcode Error", err?.message || "Product not found for this barcode.");
  } finally {
    setLoading(false);
  }
}

function normalizeProduct(p) {
  if (!p || typeof p !== "object") return null;

  const sources = [p.nutrients || {}, p.nutriments || {}, p.nutrition || {}, p.macros || {}, p.data || {}, p];

  const getField = (keys) => {
    for (const src of sources) {
      if (!src || typeof src !== 'object') continue;
      for (const k of keys) {
        if (src[k] !== undefined && src[k] !== null) return src[k];
      }
    }
    return undefined;
  };

  const toNum = (val) => {
    if (val === undefined || val === null) return 0;
    if (typeof val === 'number') return val;
    const cleaned = String(val).replace(/[^\d.-]/g, '');
    const num = parseFloat(cleaned);
    return isNaN(num) ? 0 : num;
  };

  const name = getField(['product_name', 'name', 'title', 'strMeal', 'productName', 'itemName']) || "Unknown product";
  const brand = (getField(['brands', 'brand', 'strArea', 'brandName', 'manufacturer']) || "").split(",")[0]?.trim() || "";
  const image = getField(['image_url', 'image', 'image_front_url', 'strMealThumb', 'imageUrl', 'thumb']) || "";
  const barcode = getField(['code', 'barcode', 'id', 'idMeal', 'product_id', 'ean13', 'upc']) || "";
  const quantity = getField(['quantity', 'serving_size', 'net_weight', 'product_quantity', 'weight', 'size']) || "100g";

  const calories = toNum(getField([
    'calories', 'energy-kcal_100g', 'calories_100g', 'energy_kcal_100g', 'energy-kcal', 'energy_kcal',
    'calories', 'energyKcal', 'kcal', 'energy_value', 'energy'
  ]));

  const protein = toNum(getField([
    'protein', 'proteins_100g', 'protein_100g', 'proteins', 'protein_value', 'proteins_value'
  ]));

  const carbs = toNum(getField([
    'carbs', 'carbohydrates_100g', 'carbohydrate_100g', 'carbohydrates', 'carbs_100g', 'carbohydrates_value'
  ]));

  const fat = toNum(getField([
    'fat', 'fat_100g', 'fats_100g', 'fats', 'lipid', 'lipids', 'lipides', 'fat_value'
  ]));

  const sugar = toNum(getField([
    'sugar', 'sugars_100g', 'sugar_100g', 'sugars', 'sugar_value', 'sugars_value'
  ]));

  const nutriScore = (getField(['nutritionGrade', 'nutriscore_grade', 'nutriScore', 'nutrition_grade_fr', 'nutriscore']) || "").toString().toLowerCase();
  const nova = getField(['novaGroup', 'nova_group', 'nova', 'nova_groups', 'novaGroup']) || "";

  const normalized = {
    barcode,
    name,
    brand,
    image,
    quantity,
    nutriScore,
    nova,
    macrosPer100g: { calories, protein, carbs, fat, sugar }
  };

  return normalized;
}

function renderProducts() {
  const grid = $("#products-grid");
  const count = $("#products-count");
  if (!grid) return;

  const grade = (state.selectedNutriScore || "").toLowerCase();
  const items = (state.products || []).filter(Boolean).filter(p => {
    if (!grade) return true;
    return (p.nutriScore || "").toLowerCase() === grade;
  });

  const categoryName = state.selectedProductCategory ? state.selectedProductCategory.toLowerCase() : "products";
  if (count) count.textContent = `Found ${items.length} products in ${categoryName}`;

  if (!items.length) {
    grid.innerHTML = EmptyState(
      "No products found",
      "Try a different category or barcode",
      "fa-box-open"
    );
    return;
  }

  grid.innerHTML = items.map(p => productCardHTML(p)).join("");

  $$(".product-card", grid).forEach(card => {
    card.addEventListener("click", () => {
      const barcode = card.getAttribute("data-barcode");
      const product = items.find(x => String(x.barcode) === String(barcode));
      if (!product) return;
      logProduct(product);
    });
  });
}

function productCardHTML(p) {
  const grade = (p.nutriScore || "").toUpperCase();
  const gradeColor = grade === "A" ? "bg-green-500"
    : grade === "B" ? "bg-lime-500"
      : grade === "C" ? "bg-yellow-500"
        : grade === "D" ? "bg-orange-500"
          : grade === "E" ? "bg-red-500"
            : "bg-gray-500";

  const kcal = isFinite(p.macrosPer100g.calories) ? Math.round(p.macrosPer100g.calories) : 0;

  return `
    <div class="product-card bg-white rounded-xl overflow-hidden shadow-sm hover:shadow-lg transition-all cursor-pointer group"
         data-barcode="${escapeHtml(p.barcode)}"
         title="Click to log this product">
      <div class="relative h-40 bg-gray-100 flex items-center justify-center overflow-hidden">
        <img class="w-full h-full object-contain group-hover:scale-110 transition-transform duration-300"
             src="${escapeHtml(p.image || "https://via.placeholder.com/280x160?text=Product")}"
             alt="${escapeHtml(p.name)}"
             loading="lazy" />
        ${grade ? `
          <div class="absolute top-2 left-2 ${gradeColor} text-white text-xs font-bold px-2 py-1 rounded uppercase">
            Nutri-Score ${grade}
          </div>` : ""}
        ${p.nova ? `
          <div class="absolute top-2 right-2 bg-lime-500 text-white text-xs font-bold w-6 h-6 rounded-full flex items-center justify-center" title="NOVA ${escapeHtml(p.nova)}">
            ${escapeHtml(p.nova)}
          </div>` : ""}
      </div>

      <div class="p-4">
        <p class="text-xs text-emerald-600 font-semibold mb-1 truncate">${escapeHtml(p.brand || " ")} </p>
        <h3 class="font-bold text-gray-900 mb-2 line-clamp-2 group-hover:text-emerald-600 transition-colors">
          ${escapeHtml(p.name)}
        </h3>

        <div class="flex items-center gap-3 text-xs text-gray-500 mb-3">
          <span><i class="fa-solid fa-weight-scale mr-1"></i>${escapeHtml(p.quantity || "100g")}</span>
          <span><i class="fa-solid fa-fire mr-1"></i>${kcal} kcal/100g</span>
        </div>

        <div class="grid grid-cols-4 gap-1 text-center">
          ${miniBox("Protein", `${fmt1(p.macrosPer100g.protein)}g`, "emerald")}
          ${miniBox("Carbs", `${fmt1(p.macrosPer100g.carbs)}g`, "blue")}
          ${miniBox("Fat", `${fmt1(p.macrosPer100g.fat)}g`, "purple")}
          ${miniBox("Sugar", `${fmt1(p.macrosPer100g.sugar)}g`, "orange")}
        </div>

        <div class="mt-3">
          <button class="w-full px-3 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition-all">
            Add to Food Log
          </button>
        </div>
      </div>
    </div>
  `;
}

function fmt1(x) {
  const n = Number(x);
  if (!isFinite(n)) return "0";
  return (Math.round(n * 10) / 10).toString();
}

function miniBox(label, value, tone) {
  const map = {
    emerald: ["bg-emerald-50", "text-emerald-700"],
    blue: ["bg-blue-50", "text-blue-700"],
    purple: ["bg-purple-50", "text-purple-700"],
    orange: ["bg-orange-50", "text-orange-700"],
  };
  const [bg, txt] = map[tone] || map.emerald;
  return `
    <div class="${bg} rounded p-1.5">
      <p class="text-xs font-bold ${txt}">${escapeHtml(value)}</p>
      <p class="text-[10px] text-gray-500">${label}</p>
    </div>
  `;
}

function logMeal(meal, nutrition) {
  const item = {
    logId: String(Date.now()),
    id: meal.idMeal,
    name: meal.strMeal,
    type: "meal",
    date: todayISO(),
    image: meal.strMealThumb,
    macros: {
      protein: Number(nutrition.protein || 0),
      carbs: Number(nutrition.carbs || 0),
      fat: Number(nutrition.fat || 0),
      calories: Number(nutrition.calories || 0),
    },
  };
  addToFoodLog(item);
}

function logProduct(p) {
  const item = {
    logId: String(Date.now()),
    id: p.barcode,
    name: p.name,
    type: "product",
    date: todayISO(),
    image: p.image,
    macros: {
      protein: Number(p.macrosPer100g.protein || 0),
      carbs: Number(p.macrosPer100g.carbs || 0),
      fat: Number(p.macrosPer100g.fat || 0),
      calories: Number(p.macrosPer100g.calories || 0),
    },
  };
  addToFoodLog(item);
}

function wireUI() {
  const overlay = $("#sidebar-overlay");
  const sidebar = $("#sidebar");
  const openBtn = $("#header-menu-btn");
  const closeBtn = $("#sidebar-close-btn");

  const openSidebar = () => {
    sidebar && sidebar.classList.add("open");
    overlay && overlay.classList.add("active");
  };
  const closeSidebar = () => {
    sidebar && sidebar.classList.remove("open");
    overlay && overlay.classList.remove("active");
  };

  openBtn && openBtn.addEventListener("click", openSidebar);
  closeBtn && closeBtn.addEventListener("click", closeSidebar);
  overlay && overlay.addEventListener("click", closeSidebar);

  const links = $$(".nav-link");
  if (links[0]) links[0].addEventListener("click", (e) => { e.preventDefault(); closeSidebar(); navigateTo("/home"); });
  if (links[1]) links[1].addEventListener("click", (e) => { e.preventDefault(); closeSidebar(); navigateTo("/scanner"); });
  if (links[2]) links[2].addEventListener("click", (e) => { e.preventDefault(); closeSidebar(); navigateTo("/foodlog"); });

  const backBtn = $("#back-to-meals-btn");
  backBtn && backBtn.addEventListener("click", () => navigateTo("/home"));

  const searchInput = $("#search-input");
  if (searchInput) {
    let t = null;
    searchInput.addEventListener("input", () => {
      clearTimeout(t);
      t = setTimeout(() => {
        state.searchQuery = searchInput.value || "";
        renderMeals();
      }, 150);
    });
  }

  const gridBtn = $("#grid-view-btn");
  const listBtn = $("#list-view-btn");
  const grid = $("#recipes-grid");
  const setGridView = (isGrid) => {
    if (!grid) return;
    if (isGrid) {
      grid.classList.remove("grid-cols-1");
      grid.classList.add("grid-cols-4");
      gridBtn && gridBtn.classList.add("bg-white", "shadow-sm");
      listBtn && listBtn.classList.remove("bg-white", "shadow-sm");
    } else {
      grid.classList.remove("grid-cols-4");
      grid.classList.add("grid-cols-1");
      listBtn && listBtn.classList.add("bg-white", "shadow-sm");
      gridBtn && gridBtn.classList.remove("bg-white", "shadow-sm");
    }
  };
  gridBtn && gridBtn.addEventListener("click", () => setGridView(true));
  listBtn && listBtn.addEventListener("click", () => setGridView(false));

  const logBtn = $("#log-meal-btn");
  logBtn && logBtn.addEventListener("click", () => {
    const meal = state.currentMeal;
    const nutrition = state.currentMealNutrition;
    if (!meal || !nutrition) return;
    logMeal(meal, nutrition);
  });

  const clearBtn = $("#clear-foodlog");
  clearBtn && clearBtn.addEventListener("click", () => {
    if (window.Swal) {
      Swal.fire({
        title: "Clear today's log?",
        text: "This will remove all items logged for today.",
        icon: "warning",
        showCancelButton: true,
        confirmButtonText: "Yes, clear it",
      }).then(res => {
        if (res.isConfirmed) clearTodayFoodLog();
      });
    } else {
      if (confirm("Clear today's log?")) clearTodayFoodLog();
    }
  });

  const barcodeInput = $("#barcode-input");
  const lookupBtn = $("#lookup-barcode-btn");
  lookupBtn && lookupBtn.addEventListener("click", () => {
    const val = (barcodeInput?.value || "").trim();
    if (!val) return showError("Barcode", "Please enter a barcode.");
    lookupProductByBarcode(val);
  });

  const prodSearchInput = $("#product-search-input");
  const prodSearchBtn = $("#search-product-btn");
  const searchByText = async () => {
    const q = (prodSearchInput?.value || "").trim();
    if (!q) return showError("Search", "Type a product name (e.g., Nutella, Coca-Cola).");

    if (/^\d{8,14}$/.test(q)) {
      await lookupProductByBarcode(q);
      return;
    }

    await searchProductsByName(q);
  };
  prodSearchBtn && prodSearchBtn.addEventListener("click", searchByText);
  prodSearchInput && prodSearchInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") searchByText();
  });

  $$(".nutri-score-filter").forEach(btn => {
    btn.addEventListener("click", () => {
      $$(".nutri-score-filter").forEach(b => b.classList.remove("bg-emerald-600", "text-white"));
      btn.classList.add("bg-emerald-600", "text-white");
      state.selectedNutriScore = btn.getAttribute("data-grade") || "";
      renderProducts();
    });
  });

  window.addEventListener("hashchange", router);
}

async function init() {
  wireUI();

  if (!window.location.hash) {
    window.location.hash = "#/home";
  }

  showSection("home");
  await router();

  const dateEl = $("#foodlog-date");
  if (dateEl) dateEl.textContent = formatHumanDate(new Date());
}

document.addEventListener("DOMContentLoaded", init);
