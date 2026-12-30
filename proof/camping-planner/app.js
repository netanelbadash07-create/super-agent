(function () {
  "use strict";

  var STORAGE_KEY = "meta-shlosheh-local-v1";
  var ADVISOR_KEY = "meta-shlosheh-advisor-v1";
  var SCREENS = ["הגדרת-הטיול", "רעיונות-ואפשרויות", "ציוד-ואוכל-שטח", "תורנויות-ומסלול-זמן", "סיכום-ושתיפה"];
  var STEP_LABELS = ["הגדרה", "רעיונות", "ציוד/אוכל", "תורנויות", "סיכום"];
  var TOUR_STATUSES = ["לא ידוע", "להשאיר", "בוטל"];
  var ITEM_STATUSES = ["לא נדרש", "נדרש", "מתוכנן", "ביד"];
  var AI_MODE = "מצב דוגמה/נתונים קבועים — לא AI חי";

  var state = {
    trip: {
      id: "trip-1",
      destination: "",
      startDate: "",
      endDate: "",
      people: 4,
      needs: ["אוכל"],
      budget: 1200,
      tolerance: "בינוני",
      status: "הגדרה"
    },
    options: [],
    selectedOptionId: null,
    items: [],
    tours: [],
    users: [
      { id: "u1", name: "המתכנן/ת", role: "מתכן/ת", notes: "" },
      { id: "u2", name: "בן/בת משפחה 1", role: "משתתף/ת", notes: "" },
      { id: "u3", name: "בן/בת משפחה 2", role: "משתתף/ת", notes: "" }
    ],
    activeStep: 1,
    aiAvailable: false,
    lastSavedAt: null
  };

  var els = {};

  function $(id) { return document.getElementById(id); }

  function pad(n) { return n < 10 ? "0" + n : String(n); }

  function toISODate(d) {
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  function todayISO() {
    return toISODate(new Date());
  }

  function addDays(iso, days) {
    var d = new Date(iso + "T00:00:00");
    d.setDate(d.getDate() + days);
    return toISODate(d);
  }

  function daysBetween(start, end) {
    if (!start || !end) return 0;
    var a = new Date(start + "T00:00:00");
    var b = new Date(end + "T00:00:00");
    return Math.max(0, Math.round((b - a) / 86400000) + 1);
  }

  function escapeText(s) {
    return String(s == null ? "" : s);
  }

  function uid(prefix) {
    return prefix + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  }

  function showToast(msg) {
    var t = els.toast;
    if (!t) return;
    t.textContent = msg;
    t.hidden = false;
    window.clearTimeout(showToast._timer);
    showToast._timer = window.setTimeout(function () { t.hidden = true; }, 2600);
  }

  function setStatus(el, msg, kind) {
    if (!el) return;
    el.textContent = msg || "";
    el.classList.toggle("is-error", kind === "error");
    el.classList.toggle("is-success", kind === "success");
  }

  function loadState() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      var parsed = JSON.parse(raw);
      if (parsed && parsed.trip) {
        state.trip = Object.assign(state.trip, parsed.trip);
        state.options = Array.isArray(parsed.options) ? parsed.options : [];
        state.selectedOptionId = parsed.selectedOptionId || null;
        state.items = Array.isArray(parsed.items) ? parsed.items : [];
        state.tours = Array.isArray(parsed.tours) ? parsed.tours : [];
        state.users = Array.isArray(parsed.users) ? parsed.users : state.users;
        state.activeStep = parsed.activeStep || 1;
        state.lastSavedAt = parsed.lastSavedAt || null;
      }
    } catch (e) {
      try { window.localStorage.removeItem(STORAGE_KEY); } catch (e2) {}
    }
  }

  function saveState() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
        trip: state.trip,
        options: state.options,
        selectedOptionId: state.selectedOptionId,
        items: state.items,
        tours: state.tours,
        users: state.users,
        activeStep: state.activeStep,
        lastSavedAt: state.lastSavedAt
      }));
      if (els.storageNote) els.storageNote.textContent = "נשמר במקום בדפדפן · " + new Date().toLocaleTimeString("he-IL");
      state.lastSavedAt = new Date().toISOString();
      return true;
    } catch (e) {
      setStatus(els.setupStatus, "לא ניתן לשמור את הנתונים במקום. בדוק מקום זמין בדפדפן.", "error");
      return false;
    }
  }

  function needsText() {
    return state.trip.needs.length ? state.trip.needs.join(" ו") : "אין צרכים שנבחרו";
  }

  function tripSentence() {
    var days = daysBetween(state.trip.startDate, state.trip.endDate);
    var parts = [];
    if (state.trip.destination) parts.push(state.trip.destination);
    if (state.trip.startDate && state.trip.endDate) parts.push(days + " ימים");
    if (state.trip.people) parts.push(state.trip.people + " אנשים");
    if (state.trip.needs.length) parts.push("צריך " + needsText());
    if (state.trip.startDate && state.trip.endDate) parts.push("תור");
    if (!parts.length) return "עדיין לא מלא — בסוף נראה: “2 ימים, 4 אנשים, צריך אוכל שטח ותור”.";
    return parts.join(", ") + ".";
  }

  function fitForField(field) {
    if (field === "destination") return state.trip.destination ? "יעד קבוע" : "חסר יעד";
    if (field === "people") return state.trip.people > 0 ? state.trip.people + " אנשים" : "חסר מספר";
    if (field === "dates") return state.trip.startDate && state.trip.endDate ? daysBetween(state.trip.startDate, state.trip.endDate) + " ימים" : "חסרים תאריכים";
    if (field === "needs") return needsText();
    if (field === "budget") return "₪" + Number(state.trip.budget || 0);
    if (field === "tolerance") return state.trip.tolerance;
    return "—";
  }

  function updateLiveSentence() {
    if (els.liveSentence) els.liveSentence.textContent = tripSentence();
    if (els.liveFit) els.liveFit.textContent = "מתאים ל: " + fitForField("needs") + " · " + fitForField("tolerance") + " · תקציב " + fitForField("budget");
  }

  function updateKnownRemaining() {
    if (!els.knownList || !els.remainingList) return;
    els.knownList.replaceChildren();
    els.remainingList.replaceChildren();

    var known = [];
    if (state.trip.destination) known.push("יעד: " + state.trip.destination);
    if (state.trip.startDate && state.trip.endDate) known.push("תאריכים: " + state.trip.startDate + " – " + state.trip.endDate);
    if (state.trip.people) known.push("אנשים: " + state.trip.people);
    if (state.trip.needs.length) known.push("צרכים: " + needsText());
    if (state.trip.budget) known.push("תקציב: ₪" + state.trip.budget);

    var remaining = [];
    if (!state.trip.destination) remaining.push("יעד/מקום");
    if (!state.trip.startDate || !state.trip.endDate) remaining.push("תאריכים");
    if (!state.trip.people) remaining.push("מספר אנשים");
    if (!state.trip.needs.length) remaining.push("צרכים");
    if (!state.trip.budget) remaining.push("תקציב");

    function addList(list, items) {
      items.forEach(function (text) {
        var li = document.createElement("li");
        li.textContent = text;
        list.appendChild(li);
      });
    }
    addList(els.knownList, known.length ? known : ["עדיין אין נתונים"]);
    addList(els.remainingList, remaining.length ? remaining : ["הכל מלא"]);

    if (els.fitText) {
      els.fitText.textContent = "מתאים ל: " + fitForField("needs") + " · " + fitForField("tolerance") + " · תקציב " + fitForField("budget");
    }
  }

  function updateSteps() {
    var buttons = document.querySelectorAll(".step");
    buttons.forEach(function (btn) {
      var n = Number(btn.getAttribute("data-step"));
      btn.classList.toggle("is-active", n === state.activeStep);
      btn.classList.toggle("is-done", n < state.activeStep);
      if (n === state.activeStep) btn.setAttribute("aria-current", "step");
      else btn.removeAttribute("aria-current");
    });
    if (els.stepNote) {
      els.stepNote.textContent = "שלב " + state.activeStep + " מתוך 5 · " + STEP_LABELS[state.activeStep - 1];
    }
  }

  function showScreen(id) {
    SCREENS.forEach(function (sid) {
      var el = $("screen-" + sid);
      if (!el) return;
      if (sid === id) {
        el.hidden = false;
        el.classList.add("is-active");
      } else {
        el.hidden = false;
        el.classList.remove("is-active");
      }
    });
    state.activeStep = SCREENS.indexOf(id) + 1;
    updateSteps();
    if (id === "רעיונות-ואפשרויות") renderIdeas();
    if (id === "ציוד-ואוכל-שטח") renderGear();
    if (id === "תורנויות-ומסלול-זמן") renderTours();
    if (id === "סיכום-ושתיפה") renderSummary();
    saveState();
  }

  function validateSetup() {
    var ok = true;
    function setErr(id, errId, isErr) {
      var el = $(id);
      var err = $(errId);
      if (el) el.setAttribute("aria-invalid", isErr ? "true" : "false");
      if (err) err.hidden = !isErr;
      if (isErr) ok = false;
    }
    setErr("destination", "err-destination", !state.trip.destination);
    setErr("people", "err-people", !state.trip.people || state.trip.people < 1 || state.trip.people > 30);
    setErr("start-date", "err-start", !state.trip.startDate);
    setErr("end-date", "err-end", !state.trip.endDate);
    setErr("budget", "err-budget", !state.trip.budget || Number(state.trip.budget) < 0);
    if (state.trip.startDate && state.trip.endDate && state.trip.endDate < state.trip.startDate) {
      setErr("end-date", "err-end", true);
      ok = false;
    }
    if (!state.trip.needs.length) {
      var needsErr = $("err-needs");
      if (needsErr) needsErr.hidden = false;
      ok = false;
    } else if ($("err-needs")) {
      $("err-needs").hidden = true;
    }
    return ok;
  }

  function readSetupForm() {
    state.trip.destination = $("destination").value.trim();
    state.trip.people = Number($("people").value);
    state.trip.startDate = $("start-date").value;
    state.trip.endDate = $("end-date").value;
    state.trip.budget = Number($("budget").value);
    state.trip.tolerance = $("tolerance").value;
    state.trip.needs = Array.prototype.slice.call(document.querySelectorAll('input[name="need"]:checked')).map(function (i) { return i.value; });
  }

  function renderGear() {
    if (!els.gearList || !els.foodList || !els.gearCount) return;
    els.gearList.replaceChildren();
    els.foodList.replaceChildren();

    var gear = state.items.filter(function (i) { return i.type === "ציוד"; });
    var food = state.items.filter(function (i) { return i.type === "אוכל" || i.type === "מים"; });

    function makeItem(item, list) {
      var row = document.createElement("div");
      row.className = "list-item";

      var main = document.createElement("div");
      main.className = "list-item-main";
      var title = document.createElement("div");
      title.className = "list-item-title";
      title.textContent = item.name;
      var meta = document.createElement("div");
      meta.className = "list-item-meta";
      meta.textContent = "כמות: " + (item.quantity || 0) + " · " + (item.weight || "") + " · " + (item.byRole ? "לפי תפקיד: " + item.byRole : "כפוף");
      main.appendChild(title);
      main.appendChild(meta);

      var actions = document.createElement("div");
      actions.className = "list-item-actions";
      var pill = document.createElement("span");
      pill.className = "status-pill is-" + (item.status === "לא נדרש" ? "not-needed" : item.status === "מתוכנן" ? "planned" : item.status === "ביד" ? "have" : "needed");
      pill.textContent = item.status;
      actions.appendChild(pill);

      var sel = document.createElement("select");
      sel.setAttribute("aria-label", "סטטוס ל־" + item.name);
      ITEM_STATUSES.forEach(function (s) {
        var opt = document.createElement("option");
        opt.value = s;
        opt.textContent = s;
        sel.appendChild(opt);
      });
      sel.value = item.status;
      sel.addEventListener("change", function () {
        item.status = sel.value;
        saveState();
        renderGear();
        setStatus(els.gearStatus, "עודכן: " + item.name + " — " + item.status, "success");
      });

      var qty = document.createElement("input");
      qty.type = "number";
      qty.min = "0";
      qty.value = item.quantity || 0;
      qty.setAttribute("aria-label", "כמות ל־" + item.name);
      qty.addEventListener("change", function () {
        item.quantity = Number(qty.value) || 0;
        saveState();
        renderGear();
      });

      actions.appendChild(qty);
      row.appendChild(main);
      row.appendChild(actions);
      list.appendChild(row);
    }

    gear.forEach(function (i) { makeItem(i, els.gearList); });
    food.forEach(function (i) { makeItem(i, els.foodList); });

    var remaining = state.items.filter(function (i) { return i.status !== "לא נדרש" && i.status !== "ביד"; }).length;
    els.gearCount.textContent = "נשאר לבחירה: " + remaining;

    renderAiSuggestions();
  }

  function renderAiSuggestions() {
    if (!els.aiSuggestList) return;
    els.aiSuggestList.replaceChildren();
    if (els.aiMode) els.aiMode.textContent = AI_MODE;

    var suggestions = [
      { name: "קפה לכולם", type: "אוכל", qty: state.trip.people, note: "לפי תפקיד: כולם" },
      { name: "אריזה לשטח", type: "ציוד", qty: 1, note: "לפי תפקיד: שטח" },
      { name: "מים לכולם", type: "מים", qty: state.trip.people * 2, note: "לפי תפקיד: כולם" }
    ];

    if (state.trip.needs.indexOf("נגישות") !== -1) {
      suggestions.push({ name: "מקומות נגישים לאורך המסלול", type: "ציוד", qty: 1, note: "לפי תפקיד: נגישות" });
    }
    if (state.trip.needs.indexOf("רגל") !== -1) {
      suggestions.push({ name: "מים למסלול", type: "מים", qty: state.trip.people, note: "לפי תפקיד: רגל" });
    }
    if (state.trip.needs.indexOf("אקצייט") !== -1) {
      suggestions.push({ name: "אריזה לאירוע", type: "ציוד", qty: 1, note: "לפי תפקיד: אקצייט" });
    }
    if (Number(state.trip.budget) > 0 && Number(state.trip.budget) < 800) {
      suggestions.push({ name: "חשיפה לתקציב: פחות מוצרים", type: "ציוד", qty: 0, note: "לפי תפקיד: תקציב" });
    }

    suggestions.forEach(function (s) {
      var row = document.createElement("div");
      row.className = "suggest-row";
      var text = document.createElement("span");
      text.textContent = s.name + " (" + s.type + ", " + s.qty + ") — " + s.note;
      var add = document.createElement("button");
      add.type = "button";
      add.className = "btn btn-small";
      add.textContent = "הוסף";
      add.addEventListener("click", function () {
        var exists = state.items.some(function (i) { return i.name === s.name && i.type === s.type; });
        if (exists) {
          setStatus(els.aiStatus, "כבר ברשימה: " + s.name, "error");
          return;
        }
        state.items.push({ id: uid("item"), tripId: state.trip.id, type: s.type, name: s.name, quantity: s.qty, status: "מתוכנן", note: s.note, byRole: s.note });
        saveState();
        renderGear();
        setStatus(els.aiStatus, "נוסף: " + s.name, "success");
      });
      var defer = document.createElement("button");
      defer.type = "button";
      defer.className = "btn btn-small btn-ghost";
      defer.textContent = "דחה";
      defer.addEventListener("click", function () {
        setStatus(els.aiStatus, "דחו את ההצעה: " + s.name, "success");
      });
      row.appendChild(text);
      row.appendChild(add);
      row.appendChild(defer);
      els.aiSuggestList.appendChild(row);
    });
  }

  function checkMissing() {
    if (!els.missingPanel) return;
    els.missingPanel.hidden = false;
    if (!els.missingList) return;
    els.missingList.replaceChildren();

    var missing = [];
    if (!state.trip.destination) missing.push("יעד/מקום — שלב הגדרה");
    if (!state.trip.startDate || !state.trip.endDate) missing.push("תאריכים — שלב הגדרה");
    if (!state.trip.needs.length) missing.push("צרכים — שלב הגדרה");
    if (state.trip.startDate && state.trip.endDate && state.trip.endDate < state.trip.startDate) missing.push("תאריך סוף מוקדם מההתחלה — שלב הגדרה");

    state.items.forEach(function (i) {
      if (i.status === "נדרש" || i.status === "מתוכנן") {
        missing.push(i.name + " — " + i.status + " (" + (i.quantity || 0) + ") · שלב ציוד/אוכל");
      }
    });

    state.tours.forEach(function (t) {
      if (t.status === "לא ידוע") missing.push(t.place + " — תור לא ידוע · שלב תורנויות");
      if (t.status === "להשאיר") missing.push(t.place + " — להשאיר בתור · שלב תורנויות");
    });

    if (!missing.length) {
      var li = document.createElement("li");
      li.textContent = "אין חסרים ברשימה הנוכחית.";
      els.missingList.appendChild(li);
      return;
    }
    missing.forEach(function (text) {
      var li = document.createElement("li");
      li.textContent = text;
      els.missingList.appendChild(li);
    });
  }

  function makeOption(id, name, icon, fit, hard, gear, tolerance) {
    return { id: id, tripId: state.trip.id, name: name, description: "", pros: fit, cons: hard, criteria: gear, tolerance: tolerance, status: "אפשרות" };
  }

  function defaultOptions() {
    return [
      makeOption("opt-1", "צמד בין העיירות", "מסלול רגל קצר", "מתאים ל: משפחה עם רגל, אוכל שטח, תור קצר", "מקשה על: זמן ותחבורה", ["ציוד: שורשים, מים", "אוכל: שמרני, אריזה"], "בינוני"),
      makeOption("opt-2", "אולם בגן ומסעדה", "מקום יום", "מתאים ל: נגישות, אוכל, תור קצר", "מקשה על: תקציב", ["ציוד: אריזה, שמש", "אוכל: מנות, קפה"], "נוח"),
      makeOption("opt-3", "שמורה ואופניים", "טיול אופניים", "מתאים ל: רגל/אופניים, אוכל, תור", "מקשה על: חוסן", ["ציוד: אופניים, שמש", "אוכל: מים, שמרני"], "אתגר"),
      makeOption("opt-4", "אקצייט קטן באתר", "אירוע קצר", "מתאים ל: אקצייט, נגישות, תור", "מקשה על: זמינות לא ידועה", ["ציוד: אריזה, קפה", "אוכל: מנות, מים"], "בינוני")
    ];
  }

  function renderIdeas() {
    if (!els.ideasGrid) return;
    els.ideasGrid.replaceChildren();
    if (els.ideasEmpty) els.ideasEmpty.hidden = true;
    if (els.ideasLoading) els.ideasLoading.hidden = true;

    if (!state.trip.destination || !state.trip.startDate || !state.trip.endDate) {
      if (els.ideasEmpty) {
        els.ideasEmpty.hidden = false;
        var h = document.createElement("h2");
        h.textContent = "חסר נתון להפקת אפשרויות";
        var p = document.createElement("p");
        p.textContent = "חזרו להגדרה ומלאו יעד ותאריכים.";
        els.ideasEmpty.replaceChildren(h, p);
      }
      return;
    }

    if (!state.options.length) state.options = defaultOptions();

    var filterNeed = $("filter-need") ? $("filter-need").value : "הכל";
    var filterTol = $("filter-tolerance") ? $("filter-tolerance").value : "הכל";

    var filtered = state.options.filter(function (o) {
      if (filterNeed !== "הכל") {
        var text = (o.pros || "") + " " + (o.cons || "") + " " + (o.criteria || []).join(" ");
        if (text.indexOf(filterNeed) === -1) return false;
      }
      if (filterTol !== "הכל" && o.tolerance !== filterTol) return false;
      return true;
    });

    if (!filtered.length) {
      if (els.ideasEmpty) els.ideasEmpty.hidden = false;
      return;
    }
    if (els.ideasEmpty) els.ideasEmpty.hidden = true;

    filtered.forEach(function (o) {
      var card = document.createElement("article");
      card.className = "idea";
      card.setAttribute("data-product-signature", "כרטיס-רעיון-עם-שתי-עמודות-מתאים-ל-ו-מקשה-על-ולא-רק-כותרת-תיאור");

      var head = document.createElement("div");
      head.className = "idea-head";
      var titleWrap = document.createElement("div");
      var title = document.createElement("div");
      title.className = "idea-title";
      title.textContent = o.name;
      var meta = document.createElement("div");
      meta.className = "idea-meta";
      meta.textContent = "רמת חוסן: " + o.tolerance;
      titleWrap.appendChild(title);
      titleWrap.appendChild(meta);
      var icon = document.createElement("div");
      icon.className = "idea-icon";
      icon.setAttribute("aria-hidden", "true");
      var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 24 24");
      var path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", "M4 18l6-6 4 4 6-8");
      path.setAttribute("fill", "none");
      path.setAttribute("stroke", "currentColor");
      path.setAttribute("stroke-width", "2");
      path.setAttribute("stroke-linecap", "round");
      path.setAttribute("stroke-linejoin", "round");
      svg.appendChild(path);
      icon.appendChild(svg);
      head.appendChild(titleWrap);
      head.appendChild(icon);
      card.appendChild(head);

      var cols = document.createElement("div");
      cols.className = "idea-cols";
      cols.setAttribute("data-product-signature", "מתאים-ל-מקשה-על-כשתי-עמודות-בכרטיס");
      var col1 = document.createElement("div");
      col1.className = "idea-col";
      var h1 = document.createElement("h3");
      h1.textContent = "מתאים ל";
      var ul1 = document.createElement("ul");
      (o.pros || "").split("·").forEach(function (part) {
        if (part.trim()) {
          var li = document.createElement("li");
          li.textContent = part.trim();
          ul1.appendChild(li);
        }
      });
      col1.appendChild(h1);
      col1.appendChild(ul1);

      var col2 = document.createElement("div");
      col2.className = "idea-col";
      var h2 = document.createElement("h3");
      h2.textContent = "מקשה על";
      var ul2 = document.createElement("ul");
      (o.cons || "").split("·").forEach(function (part) {
        if (part.trim()) {
          var li = document.createElement("li");
          li.textContent = part.trim();
          ul2.appendChild(li);
        }
      });
      col2.appendChild(h2);
      col2.appendChild(ul2);
      cols.appendChild(col1);
      cols.appendChild(col2);
      card.appendChild(cols);

      var actions = document.createElement("div");
      actions.className = "idea-actions";
      var auto = document.createElement("button");
      auto.type = "button";
      auto.className = "btn btn-small";
      auto.textContent = "התאם אוטומטי";
      auto.setAttribute("data-product-signature", "התאם-אוטומטי-לציוד-ואוכל-לפי-בחירות-הטיול");
      auto.addEventListener("click", function () {
        applyAutoFit(o.id);
      });
      var choose = document.createElement("button");
      choose.type = "button";
      choose.className = "btn btn-small btn-primary";
      choose.textContent = "בחר לתכנון";
      choose.addEventListener("click", function () {
        selectOption(o.id);
      });
      actions.appendChild(auto);
      actions.appendChild(choose);
      card.appendChild(actions);
      els.ideasGrid.appendChild(card);
    });

    if (els.unknownList) {
      els.unknownList.replaceChildren();
      var unknown = ["זמינות תור", "אוכל בהתאם לתפקיד", "תקציב מדויק"];
      unknown.forEach(function (t) {
        var li = document.createElement("li");
        li.textContent = t;
        els.unknownList.appendChild(li);
      });
    }
  }

  function applyAutoFit(optionId) {
    var opt = state.options.find(function (o) { return o.id === optionId; });
    if (!opt) return;
    var names = ["קפה לכולם", "אריזה לשטח", "מים לכולם"];
    names.forEach(function (name) {
      var type = name === "אריזה לשטח" ? "ציוד" : name === "מים לכולם" ? "מים" : "אוכל";
      var qty = name === "מים לכולם" ? state.trip.people * 2 : state.trip.people;
      if (!state.items.some(function (i) { return i.name === name && i.type === type; })) {
        state.items.push({ id: uid("item"), tripId: state.trip.id, type: type, name: name, quantity: qty, status: "מתוכנן", note: "אוטומטי לפי בחירה", byRole: "כולם" });
      }
    });
    saveState();
    renderGear();
    setStatus(els.gearStatus, "התאמה אוטומטית: ציוד/אוכל נוספו לפי הטיול.", "success");
    showToast("התאם אוטומטי הוסיף ציוד/אוכל לפי הטיול");
  }

  function selectOption(optionId) {
    state.selectedOptionId = optionId;
    var opt = state.options.find(function (o) { return o.id === optionId; });
    if (!opt) return;
    state.trip.status = "נבחר אפשרות";
    saveState();
    showScreen("ציוד-ואוכל-שטח");
    setStatus(els.gearStatus, "נבחרה אפשרות: " + opt.name + ". ערוך ציוד/אוכל ושמור.", "success");
  }

  function renderTours() {
    if (!els.tourList || !els.timeline) return;
    els.tourList.replaceChildren();
    els.timeline.replaceChildren();

    if (!state.tours.length) {
      state.tours = [
        { id: "tour-1", tripId: state.trip.id, place: "אולם בגן", time: "10:00", duration: "90 דק'", need: "קהל/נגישות", status: "לא ידוע", people: ["המתכנן/ת", "בן/בת משפחה 1"] },
        { id: "tour-2", tripId: state.trip.id, place: "מסעדה שטח", time: "13:00", duration: "60 דק'", need: "אוכל", status: "להשאיר", people: ["כולם"] },
        { id: "tour-3", tripId: state.trip.id, place: "מסלול רגל", time: "16:00", duration: "120 דק'", need: "רגל", status: "בוטל", people: ["בן/בת משפחה 2"] }
      ];
      saveState();
    }

    state.tours.forEach(function (t) {
      var item = document.createElement("div");
      item.className = "tour-item";
      if (t.id === state.selectedTourId) item.classList.add("is-selected");

      var strong = document.createElement("strong");
      strong.textContent = t.place + " · " + t.time;
      var span = document.createElement("span");
      span.textContent = t.duration + " · " + t.need + " · סטטוס: " + t.status;
      item.appendChild(strong);
      item.appendChild(span);

      var actions = document.createElement("div");
      actions.className = "tour-item-actions";
      var open = document.createElement("button");
      open.type = "button";
      open.className = "btn btn-small";
      open.textContent = "פרטים והתאמה";
      open.addEventListener("click", function () {
        state.selectedTourId = t.id;
        renderTours();
        renderTourDetail(t.id);
      });
      actions.appendChild(open);
      item.appendChild(actions);

      item.addEventListener("click", function (e) {
        if (e.target.closest("button")) return;
        state.selectedTourId = t.id;
        renderTours();
        renderTourDetail(t.id);
      });

      els.tourList.appendChild(item);
    });

    var events = [
      { label: "הגעה", time: "09:00" },
      { label: "תור/אירוע", time: "10:00" },
      { label: "אוכל", time: "13:00" },
      { label: "מסלול", time: "16:00" },
      { label: "חזרה", time: "18:00" }
    ];
    events.forEach(function (e) {
      var ev = document.createElement("div");
      ev.className = "timeline-event";
      ev.setAttribute("data-product-signature", "ציר-זמן-אופקי-של-הטיול-עם-אירועים-ותורנויות-עם-סטטוס-לא-ידוע-להש");
      var strong = document.createElement("strong");
      strong.textContent = e.label;
      var span = document.createElement("span");
      span.textContent = e.time;
      ev.appendChild(strong);
      ev.appendChild(span);
      els.timeline.appendChild(ev);
    });

    if (state.selectedTourId) {
      var selected = state.tours.find(function (t) { return t.id === state.selectedTourId; });
      if (selected) renderTourDetail(selected.id);
      else renderTourDetail(null);
    } else {
      renderTourDetail(null);
    }
  }

  function renderTourDetail(id) {
    if (!els.tourDetail) return;
    els.tourDetail.replaceChildren();
    var h = document.createElement("h2");
    h.textContent = "פרטי תור";
    els.tourDetail.appendChild(h);
    if (!id) {
      var p = document.createElement("p");
      p.className = "side-text";
      p.textContent = "בחר תור כדי לראות מי חייב להגיע ומי לא.";
      els.tourDetail.appendChild(p);
      return;
    }
    var t = state.tours.find(function (x) { return x.id === id; });
    if (!t) return;

    var rows = [
      ["מקום", t.place],
      ["שעה", t.time],
      ["משך", t.duration],
      ["צורך", t.need],
      ["סטטוס", t.status]
    ];
    rows.forEach(function (r) {
      var row = document.createElement("div");
      row.className = "detail-row";
      var k = document.createElement("span");
      k.textContent = r[0];
      var v = document.createElement("span");
      v.textContent = r[1];
      row.appendChild(k);
      row.appendChild(v);
      els.tourDetail.appendChild(row);
    });

    var statusRow = document.createElement("div");
    statusRow.className = "detail-row";
    statusRow.appendChild(document.createElement("span"));
    statusRow.textContent = "שנה סטטוס";
    var statusActions = document.createElement("div");
    statusActions.className = "detail-actions";
    TOUR_STATUSES.forEach(function (s) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "btn btn-small";
      b.textContent = s;
      if (t.status === s) b.setAttribute("aria-pressed", "true");
      b.addEventListener("click", function () {
        t.status = s;
        saveState();
        renderTours();
        renderTourDetail(t.id);
        setStatus(els.toursStatus, "סטטוס עודכן: " + t.place + " — " + s, "success");
      });
      statusActions.appendChild(b);
    });
    statusRow.appendChild(statusActions);
    els.tourDetail.appendChild(statusRow);

    var peopleLabel = document.createElement("div");
    peopleLabel.className = "detail-row";
    peopleLabel.textContent = "התאמה לאנשים";
    peopleLabel.setAttribute("data-product-signature", "התאמה-לאנשים-מי-חייב-להגיע-מי-לא");
    els.tourDetail.appendChild(peopleLabel);

    (t.people || []).forEach(function (p) {
      var row = document.createElement("div");
      row.className = "detail-row";
      var k = document.createElement("span");
      k.textContent = p;
      var v = document.createElement("span");
      v.textContent = "חייב/יה";
      row.appendChild(k);
      row.appendChild(v);
      els.tourDetail.appendChild(row);
    });

    var notLabel = document.createElement("div");
    notLabel.className = "detail-row";
    notLabel.textContent = "לא חייב/יה";
    els.tourDetail.appendChild(notLabel);
    var notPeople = (state.users || []).map(function (u) { return u.name; }).filter(function (n) {
      return !(t.people || []).includes(n);
    });
    if (!notPeople.length) {
      var none = document.createElement("span");
      none.textContent = "כל המשתמשים רלוונטיים";
      notLabel.appendChild(none);
    } else {
      notPeople.forEach(function (n) {
        var row = document.createElement("div");
        row.className = "detail-row";
        var k = document.createElement("span");
        k.textContent = n;
        var v = document.createElement("span");
        v.textContent = "לא";
        row.appendChild(k);
        row.appendChild(v);
        els.tourDetail.appendChild(row);
      });
    }

    var note = document.createElement("p");
    note.className = "side-text";
    note.textContent = "אין זמינות חיה מוצגת בלי חיבור. סטטוס: לא ידוע/להשאיר/בוטל.";
    note.setAttribute("data-product-signature", "סטטוס-תור-לא-ידוע-להשאיר-בוטל-בלי-להציג-זמינות-חיה-בלי-חיבור");
    els.tourDetail.appendChild(note);
  }

  function addTour() {
    var place = $("tour-place").value.trim();
    var time = $("tour-time").value;
    var duration = $("tour-duration").value.trim() || "60 דק'";
    if (!place) {
      setStatus(els.toursStatus, "חסר נתון: צריך מקום לתור.", "error");
      return;
    }
    state.tours.push({
      id: uid("tour"),
      tripId: state.trip.id,
      place: place,
      time: time || "12:00",
      duration: duration,
      need: "קהל/נגישות",
      status: "לא ידוע",
      people: ["המתכנן/ת"]
    });
    state.selectedTourId = state.tours[state.tours.length - 1].id;
    saveState();
    renderTours();
    renderTourDetail(state.selectedTourId);
    setStatus(els.toursStatus, "תור נוסף: " + place + ". ערוך סטטוס ואנשים.", "success");
  }

  function renderSummary() {
    if (!els.summaryPlan || !els.summaryMissing) return;
    els.summaryPlan.replaceChildren();
    els.summaryMissing.replaceChildren();

    var blocks = [
      { title: "טיול", lines: [
        ["יעד", state.trip.destination || "חסר"],
        ["תאריכים", (state.trip.startDate || "חסר") + " – " + (state.trip.endDate || "חסר")],
        ["אנשים", String(state.trip.people || 0)],
        ["צרכים", needsText()],
        ["תקציב", "₪" + (state.trip.budget || 0)]
      ]},
      { title: "ציוד ואוכל", lines: state.items.map(function (i) { return [i.name, i.status + " (" + (i.quantity || 0) + ")"]; }) },
      { title: "תורנויות", lines: state.tours.map(function (t) { return [t.place + " · " + t.time, t.status]; }) }
    ];

    blocks.forEach(function (b) {
      var block = document.createElement("div");
      block.className = "plan-block";
      var h = document.createElement("h3");
      h.textContent = b.title;
      block.appendChild(h);
      var ul = document.createElement("ul");
      b.lines.forEach(function (line) {
        var li = document.createElement("li");
        var k = document.createElement("span");
        k.textContent = line[0];
        var v = document.createElement("span");
        v.textContent = line[1];
        li.appendChild(k);
        li.appendChild(v);
        ul.appendChild(li);
      });
      block.appendChild(ul);
      els.summaryPlan.appendChild(block);
    });

    if (els.shareText) {
      els.shareText.textContent = "מטה שלושה — תכנין טיול\nיעד: " + (state.trip.destination || "חסר") + "\nתאריכים: " + (state.trip.startDate || "חסר") + " – " + (state.trip.endDate || "חסר") + "\nאנשים: " + (state.trip.people || 0) + "\nצרכים: " + needsText() + "\n\nציוד/אוכל:\n" + (state.items.length ? state.items.map(function (i) { return "• " + i.name + " — " + i.status; }).join("\n") : "• טרם נוסף") + "\n\nתורנויות:\n" + (state.tours.length ? state.tours.map(function (t) { return "• " + t.place + " — " + t.time + " (" + t.status + ")"; }).join("\n") : "• טרם נוסף");
    }

    var missing = [];
    if (!state.trip.destination) missing.push("יעד/מקום — שלב הגדרה");
    if (!state.trip.startDate || !state.trip.endDate) missing.push("תאריכים — שלב הגדרה");
    if (!state.trip.needs.length) missing.push("צרכים — שלב הגדרה");
    if (!state.items.length) missing.push("ציוד/אוכל — שלב ציוד/אוכל");
    if (!state.tours.length) missing.push("תורנויות — שלב תורנויות");
    state.items.filter(function (i) { return i.status === "נדרש" || i.status === "מתוכנן"; }).forEach(function (i) {
      missing.push(i.name + " — ציוד/אוכל");
    });
    state.tours.filter(function (t) { return t.status === "לא ידוע"; }).forEach(function (t) {
      missing.push(t.place + " — תורנויות (לא ידוע)");
    });

    if (!missing.length) {
      var li = document.createElement("li");
      li.textContent = "אין חסרים בתכנין.";
      els.summaryMissing.appendChild(li);
    } else {
      missing.forEach(function (m) {
        var li = document.createElement("li");
        li.textContent = m;
        els.summaryMissing.appendChild(li);
      });
    }

    if (els.summaryComplete) {
      els.summaryComplete.textContent = missing.length ? "נותרו " + missing.length + " נקודות להשלמה." : "התכנין מלא בסטטוס הנוכחי.";
    }
    if (els.unsavedWarn) els.unsavedWarn.hidden = !state.lastSavedAt;
  }

  function bindAdvisor() {
    var input = $("advisor-input");
    var output = $("advisor-output");
    var stateEl = $("advisor-state");
    var historyEl = $("advisor-history");
    if (!input || !output) return;

    function setAvailable() {
      stateEl.textContent = "המתנה ללחיצה";
      stateEl.classList.remove("is-needed");
    }

    function setBusy() {
      stateEl.textContent = "מטריד";
      stateEl.classList.add("is-needed");
      output.replaceChildren();
      var p = document.createElement("p");
      p.className = "side-text";
      p.textContent = "יועץ שטח עובד...";
      output.appendChild(p);
    }

    function setUnavailable() {
      stateEl.textContent = "לא זמין כרגע";
      stateEl.classList.add("is-needed");
      output.replaceChildren();
      var p = document.createElement("p");
      p.className = "side-text";
      p.textContent = "היועץ החי פעיל רק בתצוגה המקדימה של SUPER AGENT. בקובץ ZIP ה־bridge אינו זמין.";
      output.appendChild(p);
    }

    function loadHistory() {
      if (!historyEl) return;
      historyEl.replaceChildren();
      try {
        var raw = window.localStorage.getItem(ADVISOR_KEY);
        var list = raw ? JSON.parse(raw) : [];
        if (!Array.isArray(list)) list = [];
        list.slice(-5).forEach(function (item) {
          var p = document.createElement("p");
          p.textContent = "שאלה: " + (item.q || "") + " · תשובה: " + (item.a || "");
          historyEl.appendChild(p);
        });
      } catch (e) {
        historyEl.replaceChildren();
      }
    }

    function saveHistory(q, a) {
      try {
        var raw = window.localStorage.getItem(ADVISOR_KEY);
        var list = raw ? JSON.parse(raw) : [];
        if (!Array.isArray(list)) list = [];
        list.push({ q: q, a: a, ts: new Date().toISOString() });
        window.localStorage.setItem(ADVISOR_KEY, JSON.stringify(list.slice(-20)));
      } catch (e) {}
    }

    function ask(prompt) {
      if (!prompt || !prompt.trim()) {
        output.replaceChildren();
        var p0 = document.createElement("p");
        p0.className = "side-text";
        p0.textContent = "נדרשת שאלה קצרה.";
        output.appendChild(p0);
        return;
      }
      if (typeof window.SuperAgentAI === "undefined" || !window.SuperAgentAI || typeof window.SuperAgentAI.ask !== "function") {
        setUnavailable();
        return;
      }
      setBusy();
      try {
        var result = window.SuperAgentAI.ask(prompt.trim());
        if (result && typeof result.then === "function") {
          result.then(function (reply) {
            var text = reply && reply.text ? reply.text : String(reply || "");
            output.replaceChildren();
            var p = document.createElement("p");
            p.textContent = text || "אין תשובה.";
            output.appendChild(p);
            saveHistory(prompt.trim(), text);
            setAvailable();
          }).catch(function () {
            output.replaceChildren();
            var p2 = document.createElement("p");
            p2.className = "side-text";
            p2.textContent = "היועץ לא הצליח להגיב. נסה שוב או שאל שאלה אחרת.";
            output.appendChild(p2);
            setAvailable();
          });
        } else {
          var text2 = result && result.text ? result.text : String(result || "");
          output.replaceChildren();
          var p3 = document.createElement("p");
          p3.textContent = text2 || "אין תשובה.";
          output.appendChild(p3);
          saveHistory(prompt.trim(), text2);
          setAvailable();
        }
      } catch (e) {
        output.replaceChildren();
        var p4 = document.createElement("p");
        p4.className = "side-text";
        p4.textContent = "היועץ לא זמין בתצוגה המקדימה הזו.";
        output.appendChild(p4);
        setAvailable();
      }
    }

    $("advisor-send").addEventListener("click", function () { ask(input.value); });
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        ask(input.value);
      }
    });
    document.querySelectorAll("[data-quick]").forEach(function (b) {
      b.addEventListener("click", function () {
        input.value = b.getAttribute("data-quick") || "";
        ask(input.value);
      });
    });
    setAvailable();
    loadHistory();
  }

  function bind() {
    els.setupForm = $("setup-form");
    els.setupStatus = $("setup-status");
    els.liveSentence = $("live-sentence");
    els.liveFit = $("live-fit");
    els.knownList = $("known-list");
    els.remainingList = $("remaining-list");
    els.fitText = $("fit-text");
    els.stepNote = $("step-note");
    els.toast = $("toast");
    els.storageNote = $("storage-note");
    els.gearStatus = $("gear-status");
    els.gearCount = $("gear-count");
    els.gearList = $("gear-list");
    els.foodList = $("food-list");
    els.aiSuggestList = $("ai-suggest-list");
    els.aiMode = $("ai-mode");
    els.aiStatus = $("ai-status");
    els.missingPanel = $("missing-panel");
    els.missingList = $("missing-list");
    els.tourList = $("tour-list");
    els.timeline = $("timeline");
    els.tourDetail = $("tour-detail");
    els.toursStatus = $("tours-status");
    els.summaryPlan = $("summary-plan");
    els.summaryMissing = $("summary-missing");
    els.summaryComplete = $("summary-complete");
    els.shareText = $("share-text");
    els.unsavedWarn = $("unsaved-warn");
    els.summaryStatus = $("summary-status");
    els.shareConfirm = $("share-confirm");
    els.shareConfirmText = $("share-confirm-text");
    els.ideasGrid = $("ideas-grid");
    els.ideasEmpty = $("ideas-empty");
    els.ideasLoading = $("ideas-loading");
    els.unknownList = $("unknown-list");
    els.ideasNote = $("ideas-note");

    if (els.setupForm) {
      els.setupForm.addEventListener("submit", function (e) {
        e.preventDefault();
        readSetupForm();
        if (!validateSetup()) {
          setStatus(els.setupStatus, "יש שדות חסרים. בדוק את השדות המסומנים.", "error");
          return;
        }
        state.trip.status = "הוגדר";
        state.options = defaultOptions();
        saveState();
        updateLiveSentence();
        updateKnownRemaining();
        showScreen("רעיונות-ואפשרויות");
        setStatus(els.gearStatus, "", "");
        showToast("הטיול הוגדר. הנחה לרעיונות.");
      });
    }

    var pm = $("people-minus");
    var pp = $("people-plus");
    if (pm) pm.addEventListener("click", function () {
      var input = $("people");
      input.value = Math.max(1, Number(input.value || 1) - 1);
      readSetupForm();
      updateLiveSentence();
      updateKnownRemaining();
    });
    if (pp) pp.addEventListener("click", function () {
      var input = $("people");
      input.value = Math.min(30, Number(input.value || 1) + 1);
      readSetupForm();
      updateLiveSentence();
      updateKnownRemaining();
    });

    ["destination", "start-date", "end-date", "budget", "tolerance"].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener("input", function () {
        readSetupForm();
        updateLiveSentence();
        updateKnownRemaining();
      });
    });
    document.querySelectorAll('input[name="need"]').forEach(function (el) {
      el.addEventListener("change", function () {
        readSetupForm();
        updateLiveSentence();
        updateKnownRemaining();
      });
    });

    var demo = $("btn-setup-demo");
    if (demo) demo.addEventListener("click", function () {
      $("destination").value = "נחל בגן";
      $("start-date").value = todayISO();
      $("end-date").value = addDays(todayISO(), 1);
      $("people").value = 4;
      $("budget").value = 1200;
      $("tolerance").value = "בינוני";
      document.querySelectorAll('input[name="need"]').forEach(function (el) {
        el.checked = el.value === "אוכל" || el.value === "רגל";
      });
      readSetupForm();
      updateLiveSentence();
      updateKnownRemaining();
      setStatus(els.setupStatus, "דוגמה מלאה. לחץ 'המשך לרעיונות'.", "success");
    });

    var next = $("btn-setup-next");
    if (next) next.addEventListener("click", function () {
      if (els.setupForm) els.setupForm.requestSubmit();
    });

    $("btn-home").addEventListener("click", function () { showScreen("הגדרת-הטיול"); });

    document.querySelectorAll(".step").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var n = Number(btn.getAttribute("data-step"));
        if (n === 1) showScreen("הגדרת-הטיול");
        else if (n === 2) showScreen("רעיונות-ואפשרויות");
        else if (n === 3) showScreen("ציוד-ואוכל-שטח");
        else if (n === 4) showScreen("תורנויות-ומסלול-זמן");
        else if (n === 5) showScreen("סיכום-ושתיפה");
      });
    });

    $("btn-ideas-back").addEventListener("click", function () { showScreen("הגדרת-הטיול"); });
    $("btn-ideas-generate").addEventListener("click", function () {
      if (els.ideasLoading) els.ideasLoading.hidden = false;
      window.setTimeout(function () {
        if (els.ideasLoading) els.ideasLoading.hidden = true;
        renderIdeas();
        setStatus(els.gearStatus, "", "");
        showToast("האפשרויות הופקו מהטיול");
      }, 500);
    });
    $("btn-ideas-reset").addEventListener("click", function () {
      $("filter-need").value = "הכל";
      $("filter-tolerance").value = "הכל";
      renderIdeas();
    });
    $("filter-need").addEventListener("change", renderIdeas);
    $("filter-tolerance").addEventListener("change", renderIdeas);

    $("btn-gear-back").addEventListener("click", function () { showScreen("רעיונות-ואפשרויות"); });
    $("btn-gear-save").addEventListener("click", function () {
      saveState();
      setStatus(els.gearStatus, "הרשימה נשמרה במקום.", "success");
      showToast("הרשימה נשמרה");
    });
    $("btn-gear-check").addEventListener("click", checkMissing);
    $("btn-gear-auto").addEventListener("click", function () {
      applyAutoFit(state.selectedOptionId || (state.options[0] && state.options[0].id));
    });

    $("btn-tours-back").addEventListener("click", function () { showScreen("ציוד-ואוכל-שטח"); });
    $("btn-tours-save").addEventListener("click", function () {
      saveState();
      setStatus(els.toursStatus, "התור והמסלול נשמרו.", "success");
      showToast("נשמר");
    });
    $("btn-tour-add").addEventListener("click", addTour);

    $("btn-summary-back").addEventListener("click", function () { showScreen("תורנויות-ומסלול-זמן"); });
    $("btn-summary-share").addEventListener("click", function () {
      var ok = saveState();
      if (!ok) {
        setStatus(els.summaryStatus, "שמירה נכשלה. לא נוצר אישור שיתופה.", "error");
        return;
      }
      setStatus(els.summaryStatus, "התכנין נשמר ומוכן לשתיפה.", "success");
      if (els.shareConfirmText) els.shareConfirmText.textContent = "התכנין נשמר במקום. לחץ 'העתק טקסט' לשליחה למשפחה.";
      if (els.shareConfirm) els.shareConfirm.hidden = false;
      showToast("נשמר — אפשר לשתף");
    });
    $("share-confirm-close").addEventListener("click", function () {
      if (els.shareConfirm) els.shareConfirm.hidden = true;
    });
    $("share-confirm-copy").addEventListener("click", function () {
      copyShareText();
    });
    $("btn-summary-copy").addEventListener("click", function () {
      copyShareText();
    });
    $("btn-summary-update").addEventListener("click", function () {
      showScreen("תורנויות-ומסלול-זמן");
      setStatus(els.toursStatus, "עדכון: שנה תור/מסלול ושמור.", "success");
    });
    $("btn-summary-edit").addEventListener("click", function () {
      showScreen("ציוד-ואוכל-שטח");
    });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && els.toast && !els.toast.hidden) els.toast.hidden = true;
    });

    bindAdvisor();
  }

  function copyShareText() {
    if (!els.shareText) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(els.shareText.textContent).then(function () {
        setStatus(els.summaryStatus, "הטקסט הועתק.", "success");
        showToast("הטקסט הועתק");
      }).catch(function () {
        setStatus(els.summaryStatus, "לא ניתן להעתק. אפשר לבחור ולהעתק ידנית.", "error");
      });
    } else {
      setStatus(els.summaryStatus, "הדפדפן אינו תומך בהעתקה. בחר את הטקסט ידנית.", "error");
    }
  }

  function init() {
    loadState();
    bind();
    $("destination").value = state.trip.destination || "";
    $("people").value = state.trip.people || 4;
    $("start-date").value = state.trip.startDate || "";
    $("end-date").value = state.trip.endDate || "";
    $("budget").value = state.trip.budget || 0;
    $("tolerance").value = state.trip.tolerance || "בינוני";
    document.querySelectorAll('input[name="need"]').forEach(function (el) {
      el.checked = state.trip.needs.indexOf(el.value) !== -1;
    });
    updateLiveSentence();
    updateKnownRemaining();
    updateSteps();
    if (state.activeStep > 1) {
      var ids = ["הגדרת-הטיול", "רעיונות-ואפשרויות", "ציוד-ואוכל-שטח", "תורנויות-ומסלול-זמן", "סיכום-ושתיפה"];
      showScreen(ids[state.activeStep - 1]);
    } else {
      showScreen("הגדרת-הטיול");
    }
    if (els.storageNote) els.storageNote.textContent = "נשמר במקום בדפדפן";
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();