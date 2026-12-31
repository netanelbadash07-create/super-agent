/**
 * מיקולוג (MycoLog) - מנוע אפליקציה מקומי ללא innerHTML
 * תקני בטיחות: שימוש מלא ב-createElement, textContent, replaceChildren ו-document.createElementNS
 */

(function () {
  'use strict';

  var STORAGE_KEY = 'mycolog_db_v1';

  // מודל נתונים ראשוני אמין
  var defaultDb = {
    chambers: [
      {
        id: 'CH-01',
        name: 'אמבטיית מונטוב אלפא',
        strainId: 'oyster',
        strainName: 'אויסטר אפור (Pleurotus ostreatus)',
        substrateType: 'monotub',
        substrateMethodHeb: 'אמבטיית מונטוב',
        inoculationDate: '2025-02-01',
        currentStage: 'fruiting',
        currentStageHeb: 'שלב פריחה (Fruiting)',
        cycleDay: 14,
        colonizationPct: 88,
        targetTempMin: 21.0,
        targetTempMax: 24.5,
        targetHumidityMin: 88,
        isQuarantined: false,
        initDrySubstrateGrams: 500,
        notes: 'קשרים היאליים חזקים, לחות אופטימלית'
      },
      {
        id: 'CH-02',
        name: 'שקית פילטר רעמת אריה #B',
        strainId: 'lions_mane',
        strainName: 'רעמת האריה (Hericium erinaceus)',
        substrateType: 'bag',
        substrateMethodHeb: 'שקית פילטר מעוקרת',
        inoculationDate: '2025-02-06',
        currentStage: 'incubation',
        currentStageHeb: 'הדגרה בחושך (Incubation)',
        cycleDay: 9,
        colonizationPct: 62,
        targetTempMin: 22.0,
        targetTempMax: 25.0,
        targetHumidityMin: 85,
        isQuarantined: false,
        initDrySubstrateGrams: 450,
        notes: 'קורים לבנים צפופים על שבבי אלון'
      },
      {
        id: 'CH-03',
        name: 'אמבט מונטוב חשד #MT-03',
        strainId: 'shiitake',
        strainName: 'שיטאקי (Lentinula edodes)',
        substrateType: 'monotub',
        substrateMethodHeb: 'אמבטיית מונטוב',
        inoculationDate: '2025-01-28',
        currentStage: 'quarantine',
        currentStageHeb: 'בהסגר חירום',
        cycleDay: 18,
        colonizationPct: 74,
        targetTempMin: 20.0,
        targetTempMax: 23.0,
        targetHumidityMin: 80,
        isQuarantined: true,
        initDrySubstrateGrams: 600,
        notes: 'חשד לטריכודרמה בשוליים - הופעל נוהל בידוד'
      },
      {
        id: 'CH-04',
        name: 'צנצנת דוחן #GJ-09',
        strainId: 'kings',
        strainName: 'אויסטר מלך (Pleurotus eryngii)',
        substrateType: 'grain_jar',
        substrateMethodHeb: 'צנצנת דגנים',
        inoculationDate: '2025-02-10',
        currentStage: 'incubation',
        currentStageHeb: 'הדגרה',
        cycleDay: 5,
        colonizationPct: 35,
        targetTempMin: 23.0,
        targetTempMax: 26.0,
        targetHumidityMin: 70,
        isQuarantined: false,
        initDrySubstrateGrams: 300,
        notes: 'קולוניזציית נבגים ראשונית'
      }
    ],
    observations: {
      'CH-01': [
        {
          id: 'OBS-01',
          chamberId: 'CH-01',
          timestamp: '2025-02-14 09:30',
          temperatureCelsius: 23.8,
          humidityPercentage: 91,
          faeCount: 3,
          misted: true,
          pinsSpotted: false,
          notes: 'ריסוס בוקר בוצע, אין ריחות לוואי'
        }
      ]
    },
    flushes: {
      'CH-01': [
        {
          flushNumber: 1,
          harvestDate: '2025-02-14',
          wetWeightGrams: 480,
          dryWeightGrams: 44,
          isCompleted: false
        }
      ]
    },
    activeChamberId: 'CH-01'
  };

  // טעינה / שמירה ב-localStorage
  function loadState() {
    try {
      var saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        var parsed = JSON.parse(saved);
        if (parsed && parsed.chambers && parsed.chambers.length) {
          return parsed;
        }
      }
    } catch (e) {
      console.warn('MycoLog: לא ניתן לקרוא נתונים מקומיים, נטען מצב ברירת מחדל', e);
    }
    return defaultDb;
  }

  function saveState(state) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.error('MycoLog: שגיאה בשמירת נתונים מקומיים', e);
    }
  }

  var state = loadState();

  // עזרי DOM בטוחים
  function showToast(message) {
    var container = document.getElementById('system-toast-container');
    if (!container) return;
    var toast = document.createElement('div');
    toast.className = 'toast-msg';
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(function () {
      if (toast.parentNode) {
        toast.parentNode.removeChild(toast);
      }
    }, 3800);
  }

  function getActiveChamber() {
    var found = null;
    for (var i = 0; i < state.chambers.length; i++) {
      if (state.chambers[i].id === state.activeChamberId) {
        found = state.chambers[i];
        break;
      }
    }
    return found || state.chambers[0];
  }

  // עדכון סטטיסטיקות עליונות
  function updateTacticalHeaderStats() {
    var totalEl = document.getElementById('stat-total-chambers');
    var avgColEl = document.getElementById('stat-avg-colonization');
    var quarEl = document.getElementById('stat-quarantined-count');

    if (totalEl) totalEl.textContent = String(state.chambers.length);

    var sumPct = 0;
    var quarCount = 0;
    for (var i = 0; i < state.chambers.length; i++) {
      sumPct += state.chambers[i].colonizationPct || 0;
      if (state.chambers[i].isQuarantined) quarCount++;
    }

    var avg = state.chambers.length ? Math.round(sumPct / state.chambers.length) : 0;
    if (avgColEl) avgColEl.textContent = avg + '%';
    if (quarEl) quarEl.textContent = String(quarCount);
  }

  // ציור רשת קורים וקטורית דינמית (SVG) במפת שטח המיצליום
  function renderMyceliumMesh(svgId, coveragePct) {
    var svg = document.getElementById(svgId);
    if (!svg) return;

    while (svg.firstChild) {
      svg.removeChild(svg.firstChild);
    }

    var svgNS = 'http://www.w3.org/2000/svg';
    var width = 600;
    var height = 240;

    // רקע כהה פנימי
    var bgRect = document.createElementNS(svgNS, 'rect');
    bgRect.setAttribute('width', '100%');
    bgRect.setAttribute('height', '100%');
    bgRect.setAttribute('fill', '#0e120e');
    svg.appendChild(bgRect);

    // נקודות מוצא של קורים
    var nodeCount = Math.floor(coveragePct * 0.4) + 12;
    var nodes = [];
    for (var i = 0; i < nodeCount; i++) {
      nodes.push({
        x: Math.round(20 + Math.random() * (width - 40)),
        y: Math.round(20 + Math.random() * (height - 40)),
        r: (Math.random() * 2.5 + 1.2).toFixed(1)
      });
    }

    // חיבורי קורים (Hyphae filaments)
    for (var j = 0; j < nodes.length; j++) {
      for (var k = j + 1; k < nodes.length; k++) {
        var dx = nodes[j].x - nodes[k].x;
        var dy = nodes[j].y - nodes[k].y;
        var dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < 85) {
          var line = document.createElementNS(svgNS, 'line');
          line.setAttribute('x1', String(nodes[j].x));
          line.setAttribute('y1', String(nodes[j].y));
          line.setAttribute('x2', String(nodes[k].x));
          line.setAttribute('y2', String(nodes[k].y));
          line.setAttribute('stroke', '#F4F4EE');
          line.setAttribute('stroke-width', (0.6 + (1 - dist / 85) * 1.4).toFixed(2));
          line.setAttribute('stroke-opacity', (0.2 + (1 - dist / 85) * 0.7).toFixed(2));
          svg.appendChild(line);
        }
      }
    }

    // צמתי מיצליום
    for (var n = 0; n < nodes.length; n++) {
      var circle = document.createElementNS(svgNS, 'circle');
      circle.setAttribute('cx', String(nodes[n].x));
      circle.setAttribute('cy', String(nodes[n].y));
      circle.setAttribute('r', String(nodes[n].r));
      circle.setAttribute('fill', '#F4F4EE');
      circle.setAttribute('fill-opacity', '0.85');
      svg.appendChild(circle);
    }
  }

  // ציור מדפי המעבדה (Active Chambers)
  function renderIncubatorRack(filterMethod) {
    var container = document.getElementById('incubator-rack-list');
    if (!container) return;

    while (container.firstChild) {
      container.removeChild(container.firstChild);
    }

    var chambers = state.chambers;
    if (filterMethod && filterMethod !== 'all') {
      chambers = chambers.filter(function (c) {
        return c.substrateType === filterMethod;
      });
    }

    if (chambers.length === 0) {
      var emptyBox = document.createElement('div');
      emptyBox.className = 'rack-shelf-row';
      emptyBox.style.padding = '24px';
      emptyBox.style.textAlign = 'center';
      var emptyText = document.createElement('p');
      emptyText.textContent = 'לא נמצאו תאי גידול תחת הסינון שנבחר.';
      emptyBox.appendChild(emptyText);
      container.appendChild(emptyBox);
      return;
    }

    chambers.forEach(function (chamber) {
      var shelfRow = document.createElement('div');
      shelfRow.className = 'rack-shelf-row' + (chamber.isQuarantined ? ' quarantined' : '');

      var mainBar = document.createElement('div');
      mainBar.className = 'shelf-main-bar';

      // מחוון אנכי ביולוגי
      var bioInd = document.createElement('div');
      bioInd.className = 'shelf-bio-indicator' + (chamber.isQuarantined ? ' danger' : '');
      mainBar.appendChild(bioInd);

      // מונה ימים ושלב
      var cycleCol = document.createElement('div');
      cycleCol.className = 'shelf-cycle-counter';
      var daysNum = document.createElement('span');
      daysNum.className = 'cycle-days-num mono';
      daysNum.textContent = 'יום ' + chamber.cycleDay;
      var stageTag = document.createElement('span');
      stageTag.className = 'cycle-stage-tag';
      stageTag.textContent = chamber.currentStageHeb;
      cycleCol.appendChild(daysNum);
      cycleCol.appendChild(stageTag);
      mainBar.appendChild(cycleCol);

      // פרטי תא
      var detailsCol = document.createElement('div');
      detailsCol.className = 'shelf-details';

      var topLine = document.createElement('div');
      topLine.className = 'shelf-top-line';
      var nameSpan = document.createElement('span');
      nameSpan.className = 'chamber-name-text';
      nameSpan.textContent = chamber.name;
      var strainSpan = document.createElement('span');
      strainSpan.className = 'strain-badge';
      strainSpan.textContent = chamber.strainName;
      topLine.appendChild(nameSpan);
      topLine.appendChild(strainSpan);
      detailsCol.appendChild(topLine);

      var paramsRow = document.createElement('div');
      paramsRow.className = 'shelf-params-row';

      var p1 = document.createElement('span');
      p1.textContent = 'מצע: ' + chamber.substrateMethodHeb;
      var p2 = document.createElement('span');
      p2.textContent = 'יעד: ' + chamber.targetTempMin + '°C - ' + chamber.targetTempMax + '°C';
      var p3 = document.createElement('span');
      p3.textContent = 'לחות יעד: ' + chamber.targetHumidityMin + '%+';

      paramsRow.appendChild(p1);
      paramsRow.appendChild(p2);
      paramsRow.appendChild(p3);
      detailsCol.appendChild(paramsRow);
      mainBar.appendChild(detailsCol);

      // תצוגת מיקרו-כיסוי וכפתור בחירה
      var edgeCol = document.createElement('div');
      edgeCol.className = 'shelf-actions-edge';

      var miniPrev = document.createElement('div');
      miniPrev.className = 'mini-colonization-preview';
      var miniLabel = document.createElement('span');
      miniLabel.className = 'mini-mesh-pct mono';
      miniLabel.textContent = chamber.colonizationPct + '%';
      miniPrev.appendChild(miniLabel);
      edgeCol.appendChild(miniPrev);

      var inspectBtn = document.createElement('button');
      inspectBtn.type = 'button';
      inspectBtn.className = 'btn-inspect-chamber';
      inspectBtn.textContent = 'כניסה לתא גידול';
      inspectBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        selectChamberAndNavigate(chamber.id, 'screen-log');
      });
      edgeCol.appendChild(inspectBtn);

      mainBar.appendChild(edgeCol);

      mainBar.addEventListener('click', function () {
        selectChamber(chamber.id);
      });

      shelfRow.appendChild(mainBar);
      container.appendChild(shelfRow);
    });
  }

  // בחירת תא פעיל ועדכון כל הסלקטים
  function selectChamber(chamberId) {
    state.activeChamberId = chamberId;
    saveState(state);
    syncChamberSelectors();
    updateMacroInspectionCard();
    updateQuarantineBanner();
    updateHarvestScreen();
  }

  function selectChamberAndNavigate(chamberId, screenId) {
    selectChamber(chamberId);
    navigateToScreen(screenId);
  }

  function syncChamberSelectors() {
    var selectIds = ['macro-chamber-select', 'log-chamber-select', 'harvest-chamber-select'];
    selectIds.forEach(function (id) {
      var select = document.getElementById(id);
      if (!select) return;

      while (select.firstChild) {
        select.removeChild(select.firstChild);
      }

      state.chambers.forEach(function (c) {
        var opt = document.createElement('option');
        opt.value = c.id;
        opt.textContent = c.name + ' (' + c.strainName + ')';
        if (c.id === state.activeChamberId) {
          opt.selected = true;
        }
        select.appendChild(opt);
      });
    });
  }

  // עדכון כרטיס תצפית מאקרו
  function updateMacroInspectionCard() {
    var chamber = getActiveChamber();
    if (!chamber) return;

    var pctEl = document.getElementById('mesh-coverage-pct');
    if (pctEl) pctEl.textContent = String(chamber.colonizationPct);

    var notesSnippet = document.getElementById('macro-notes-snippet');
    if (notesSnippet) {
      notesSnippet.textContent = chamber.notes || 'קורים בריאים, ללא תסמיני מזהמים.';
    }

    renderMyceliumMesh('mycelium-mesh-svg', chamber.colonizationPct);

    // עדכון ציר שלבי חיים
    var step1 = document.getElementById('step-incubation');
    var step2 = document.getElementById('step-fruiting');
    var step3 = document.getElementById('step-flush1');
    var step4 = document.getElementById('step-flush2');

    var steps = [step1, step2, step3, step4];
    steps.forEach(function (s) {
      if (s) {
        s.classList.remove('is-complete', 'is-current');
      }
    });

    if (chamber.currentStage === 'incubation') {
      if (step1) step1.classList.add('is-current');
    } else if (chamber.currentStage === 'fruiting') {
      if (step1) step1.classList.add('is-complete');
      if (step2) step2.classList.add('is-current');
    } else {
      if (step1) step1.classList.add('is-complete');
      if (step2) step2.classList.add('is-complete');
      if (step3) step3.classList.add('is-current');
    }
  }

  // עדכון באנר הסגר חירום
  function updateQuarantineBanner() {
    var chamber = getActiveChamber();
    var banner = document.getElementById('quarantine-banner-alert');
    var titleEl = document.getElementById('quarantine-status-title');
    var msgEl = document.getElementById('quarantine-status-msg');
    var toggleBtn = document.getElementById('btn-toggle-quarantine');

    if (!banner || !chamber) return;

    if (chamber.isQuarantined) {
      banner.style.display = 'block';
      if (titleEl) titleEl.textContent = 'סטטוס הסגר ביולוגי: פעיל עבור ' + chamber.name;
      if (msgEl) msgEl.textContent = 'התראות פתיחת המכסה והאוורור הושבתו כדי למנוע הפצת נבגים בחלל.';
      if (toggleBtn) toggleBtn.textContent = 'ביטול הסגר ידני';
    } else {
      banner.style.display = 'block';
      if (titleEl) titleEl.textContent = 'סטטוס סטריליות: תקין עבור ' + chamber.name;
      if (msgEl) msgEl.textContent = 'אין אבחנת עובש פעילה בתא זה. סבבי אוורור FAE מתקיימים כסדרם.';
      if (toggleBtn) toggleBtn.textContent = 'הפעל הסגר מונע';
    }
  }

  // ניווט בין מסכים
  function navigateToScreen(targetScreenId) {
    var screens = document.querySelectorAll('.screen-panel');
    var navButtons = document.querySelectorAll('.spindle-node');

    screens.forEach(function (screen) {
      if (screen.id === targetScreenId) {
        screen.classList.add('is-active');
      } else {
        screen.classList.remove('is-active');
      }
    });

    navButtons.forEach(function (btn) {
      if (btn.getAttribute('data-target') === targetScreenId) {
        btn.classList.add('is-active');
      } else {
        btn.classList.remove('is-active');
      }
    });

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // אתחול אירועי יומן אקלים
  function initClimateLogEvents() {
    var tempSlider = document.getElementById('input-temp-slider');
    var tempValDisplay = document.getElementById('temp-val-display');
    var tempGaugeCircle = document.getElementById('temp-gauge-circle');

    var rhSlider = document.getElementById('input-rh-slider');
    var rhValDisplay = document.getElementById('rh-val-display');
    var rhGaugeCircle = document.getElementById('rh-gauge-circle');

    function updateTemp(val) {
      var num = parseFloat(val);
      if (isNaN(num)) return;
      if (tempValDisplay) tempValDisplay.textContent = num.toFixed(1);
      if (tempGaugeCircle) {
        var pct = (num - 15) / (32 - 15);
        var offset = 314 - pct * 240;
        tempGaugeCircle.style.strokeDashoffset = String(Math.max(0, offset));
      }
    }

    function updateRh(val) {
      var num = parseInt(val, 10);
      if (isNaN(num)) return;
      if (rhValDisplay) rhValDisplay.textContent = String(num);
      if (rhGaugeCircle) {
        var pct = (num - 50) / 50;
        var offset = 314 - pct * 250;
        rhGaugeCircle.style.strokeDashoffset = String(Math.max(0, offset));
      }
    }

    if (tempSlider) {
      tempSlider.addEventListener('input', function () {
        updateTemp(tempSlider.value);
      });
    }

    if (rhSlider) {
      rhSlider.addEventListener('input', function () {
        updateRh(rhSlider.value);
      });
    }

    var tempDecBtn = document.getElementById('btn-temp-dec');
    var tempIncBtn = document.getElementById('btn-temp-inc');
    if (tempDecBtn && tempSlider) {
      tempDecBtn.addEventListener('click', function () {
        var next = (parseFloat(tempSlider.value) - 0.5).toFixed(1);
        if (next >= 15) {
          tempSlider.value = next;
          updateTemp(next);
        }
      });
    }
    if (tempIncBtn && tempSlider) {
      tempIncBtn.addEventListener('click', function () {
        var next = (parseFloat(tempSlider.value) + 0.5).toFixed(1);
        if (next <= 32) {
          tempSlider.value = next;
          updateTemp(next);
        }
      });
    }

    var rhDecBtn = document.getElementById('btn-rh-dec');
    var rhIncBtn = document.getElementById('btn-rh-inc');
    if (rhDecBtn && rhSlider) {
      rhDecBtn.addEventListener('click', function () {
        var next = parseInt(rhSlider.value, 10) - 2;
        if (next >= 50) {
          rhSlider.value = String(next);
          updateRh(next);
        }
      });
    }
    if (rhIncBtn && rhSlider) {
      rhIncBtn.addEventListener('click', function () {
        var next = parseInt(rhSlider.value, 10) + 2;
        if (next <= 99) {
          rhSlider.value = String(next);
          updateRh(next);
        }
      });
    }

    // שקופית השוואה (Ghost Onion Skinning)
    var ghostRangeInput = document.getElementById('ghost-range-input');
    var ghostRangeVal = document.getElementById('ghost-range-val');
    var yesterdayLayer = document.getElementById('layer-yesterday');
    var dividerLine = document.getElementById('ghost-divider-line');

    if (ghostRangeInput) {
      ghostRangeInput.addEventListener('input', function () {
        var val = ghostRangeInput.value;
        if (ghostRangeVal) ghostRangeVal.textContent = val + '%';
        if (yesterdayLayer) yesterdayLayer.style.opacity = (val / 100).toFixed(2);
        if (dividerLine) dividerLine.style.right = val + '%';
      });
    }

    // מונה חילופי אוויר צח FAE
    var faeCounterDisplay = document.getElementById('fae-counter-display');
    var recordFaeBtn = document.getElementById('btn-record-fae');
    var faeCount = 3;

    if (recordFaeBtn) {
      recordFaeBtn.addEventListener('click', function () {
        faeCount++;
        if (faeCounterDisplay) faeCounterDisplay.textContent = String(faeCount);
        showToast('מחזור אוורור FAE נרשם בהצלחה (' + faeCount + ' היום)');
      });
    }

    // מתגי מגע מהירים (Glove Toggles)
    var sprayBtn = document.getElementById('toggle-spray');
    var faeStatusBtn = document.getElementById('toggle-fae-status');
    var pinsBtn = document.getElementById('toggle-pins');

    [sprayBtn, faeStatusBtn, pinsBtn].forEach(function (btn) {
      if (!btn) return;
      btn.addEventListener('click', function () {
        var current = btn.getAttribute('data-active') === 'true';
        var next = !current;
        btn.setAttribute('data-active', String(next));
        btn.setAttribute('aria-pressed', String(next));
        if (next) {
          btn.classList.add('is-on');
        } else {
          btn.classList.remove('is-on');
        }
        var chip = btn.querySelector('.toggle-status-chip');
        if (chip) {
          chip.textContent = next ? 'הושלם' : 'לא בוצע';
        }
      });
    });

    // שמירת תצפית יומית
    var saveLogBtn = document.getElementById('btn-save-log-entry');
    if (saveLogBtn) {
      saveLogBtn.addEventListener('click', function () {
        var notesInput = document.getElementById('log-quick-notes');
        var chamber = getActiveChamber();
        if (!chamber) return;

        var temp = tempSlider ? parseFloat(tempSlider.value) : 23.8;
        var rh = rhSlider ? parseInt(rhSlider.value, 10) : 91;
        var note = notesInput ? notesInput.value.trim() : '';

        var newObs = {
          id: 'OBS-' + Date.now(),
          chamberId: chamber.id,
          timestamp: new Date().toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }),
          temperatureCelsius: temp,
          humidityPercentage: rh,
          faeCount: faeCount,
          notes: note || 'תצפית יומית תקינה'
        };

        if (!state.observations[chamber.id]) {
          state.observations[chamber.id] = [];
        }
        state.observations[chamber.id].unshift(newObs);

        // עדכון יום המחזור
        chamber.cycleDay = (chamber.cycleDay || 1) + 1;
        saveState(state);
        updateTacticalHeaderStats();
        renderIncubatorRack();

        showToast('תצפית יומית נשמרה וסונכרנה עבור ' + chamber.name);
      });
    }
  }

  // אתחול יועץ AI ומעבדת סריקת פתוגנים
  function initAdvisorEvents() {
    var scanBtn = document.getElementById('btn-trigger-ai-scan');
    var hudState = document.getElementById('hud-analysis-state');
    var confPctVal = document.getElementById('confidence-pct-val');
    var confBarFill = document.getElementById('confidence-bar-fill');
    var diagTitle = document.getElementById('meter-diagnosis-title');
    var targetSpot = document.getElementById('target-contam-spot');
    var queryForm = document.getElementById('advisor-query-form');
    var queryInput = document.getElementById('advisor-user-query');
    var dialogOutput = document.getElementById('advisor-dialog-output');

    var sampleCleanBtn = document.getElementById('btn-load-sample-clean');
    var sampleTrichBtn = document.getElementById('btn-load-sample-trich');
    var sampleCobwebBtn = document.getElementById('btn-load-sample-cobweb');

    function applyDiagnosis(name, confidence, riskText, hudText, spotColor) {
      if (diagTitle) diagTitle.textContent = name;
      if (confPctVal) confPctVal.textContent = confidence + '%';
      if (confBarFill) confBarFill.style.width = confidence + '%';
      if (hudState) hudState.textContent = hudText;

      var riskEl = document.getElementById('risk-val-text');
      if (riskEl) riskEl.textContent = riskText;

      if (targetSpot) {
        targetSpot.style.display = confidence > 20 ? 'block' : 'none';
        if (spotColor) {
          targetSpot.style.background = spotColor;
        }
      }
    }

    if (sampleCleanBtn) {
      sampleCleanBtn.addEventListener('click', function () {
        applyDiagnosis('מיצליום בריא (No Pathogen Detected)', 98, 'אפס (סטרילי לחלוטין)', 'דגימה נקייה ללא מזהמים', '#F4F4EE');
        showToast('נטענה דגימת ביקורת סטרילית');
      });
    }

    if (sampleTrichBtn) {
      sampleTrichBtn.addEventListener('click', function () {
        applyDiagnosis('טריכודרמה הרציאנום (Trichoderma Harzianum)', 94, 'קריטי (נבגים נישאים באוויר תוך 6-12 שעות)', 'נמצא מוקד אזמרגד חשוד', 'radial-gradient(circle, #38b000 0%, #1b4332 80%)');
        showToast('נטענה דגימת עובש ירוק Trichoderma');
      });
    }

    if (sampleCobwebBtn) {
      sampleCobwebBtn.addEventListener('click', function () {
        applyDiagnosis('עובש קורי עכביש (Cladobotryum / Cobweb Mold)', 89, 'בינוני-גבוה (מתפשט מהר, מגיב למי חמצן 3%)', 'נמצאו קורים אפורים רכים', 'radial-gradient(circle, #8a817c 0%, #463f3a 80%)');
        showToast('נטענה דגימת Cobweb Mold');
      });
    }

    if (scanBtn) {
      scanBtn.addEventListener('click', function () {
        if (hudState) hudState.textContent = 'מבצע סריקה אופטית ומורפולוגית...';
        setTimeout(function () {
          applyDiagnosis('טריכודרמה הרציאנום (Trichoderma Harzianum)', 94, 'קריטי (נבגים נישאים באוויר תוך 6-12 שעות)', 'ניתוח הסתיים - עובש פעיל', 'radial-gradient(circle, #38b000 0%, #1b4332 80%)');
          showToast('סריקה הושלמה: זוהה סיכון גבוה לעובש ירוק');
        }, 600);
      });
    }

    // הפעלת נוהל הסגר
    var quarantineActionBtn = document.getElementById('btn-quarantine-action-main');
    var toggleQuarantineBtn = document.getElementById('btn-toggle-quarantine');

    function toggleChamberQuarantine(forceQuarantine) {
      var chamber = getActiveChamber();
      if (!chamber) return;

      if (typeof forceQuarantine === 'boolean') {
        chamber.isQuarantined = forceQuarantine;
      } else {
        chamber.isQuarantined = !chamber.isQuarantined;
      }

      chamber.currentStageHeb = chamber.isQuarantined ? 'בהסגר חירום' : 'שלב פריחה (Fruiting)';
      saveState(state);
      updateQuarantineBanner();
      updateTacticalHeaderStats();
      renderIncubatorRack();

      var msg = chamber.isQuarantined
        ? 'נוהל הסגר הופעל: תא ' + chamber.name + ' בודד בהצלחה.'
        : 'נוהל הסגר בוטל עבור ' + chamber.name + '.';
      showToast(msg);
    }

    if (quarantineActionBtn) {
      quarantineActionBtn.addEventListener('click', function () {
        toggleChamberQuarantine(true);
      });
    }

    if (toggleQuarantineBtn) {
      toggleQuarantineBtn.addEventListener('click', function () {
        toggleChamberQuarantine();
      });
    }

    // שליחת שאלה ליועץ AI (תמיכה מלאה ב-window.SuperAgentAI.ask בלחיצה)
    if (queryForm && queryInput && dialogOutput) {
      queryForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var q = queryInput.value.trim();
        if (!q) return;

        // הוספת הודעת המשתמש
        var userMsgDiv = document.createElement('div');
        userMsgDiv.className = 'ai-msg';
        var userSpeaker = document.createElement('span');
        userSpeaker.className = 'speaker-tag';
        userSpeaker.style.color = 'var(--text)';
        userSpeaker.textContent = 'מגדל:';
        var userText = document.createElement('p');
        userText.className = 'dialog-text';
        userText.textContent = q;
        userMsgDiv.appendChild(userSpeaker);
        userMsgDiv.appendChild(userText);
        dialogOutput.appendChild(userMsgDiv);
        queryInput.value = '';

        // הכנת בועת תגובת AI
        var aiMsgDiv = document.createElement('div');
        aiMsgDiv.className = 'ai-msg';
        var aiSpeaker = document.createElement('span');
        aiSpeaker.className = 'speaker-tag';
        aiSpeaker.textContent = 'מיקולוג AI:';
        var aiText = document.createElement('p');
        aiText.className = 'dialog-text';
        aiText.textContent = 'מנתח פרוטוקול מיקולוגי...';
        aiMsgDiv.appendChild(aiSpeaker);
        aiMsgDiv.appendChild(aiText);
        dialogOutput.appendChild(aiMsgDiv);

        dialogOutput.scrollTop = dialogOutput.scrollHeight;

        if (window.SuperAgentAI && typeof window.SuperAgentAI.ask === 'function') {
          window.SuperAgentAI.ask('אתה מומחה מיקולוגיה בכיר. ענה בעברית קצרה ומדויקת לשאלת המגדל: ' + q)
            .then(function (ans) {
              aiText.textContent = ans || 'לא התקבלה תשובה מפורטת מהמודל.';
              dialogOutput.scrollTop = dialogOutput.scrollHeight;
            })
            .catch(function (err) {
              aiText.textContent = 'תשובה מקומית: ' + getLocalFallbackAnswer(q);
              dialogOutput.scrollTop = dialogOutput.scrollHeight;
            });
        } else {
          setTimeout(function () {
            aiText.textContent = 'מצב מקומי (External AI פעיל בסביבת Preview): ' + getLocalFallbackAnswer(q);
            dialogOutput.scrollTop = dialogOutput.scrollHeight;
          }, 400);
        }
      });
    }

    function getLocalFallbackAnswer(q) {
      var lower = q.toLowerCase();
      if (lower.indexOf('סכין') > -1 || lower.indexOf('לחתוך') > -1) {
        return 'איננו ממליצים לחתוך את המצע הנגוע בסכין אם הוא כבר ירוק - החיתוך ירעיד את הרשת ויעיף נבגים. אם המוקד קטן מ-1 ס"מ ניתן להספיגו במי חמצן 3% בעזרת צמר גפן ללא לחץ.';
      }
      if (lower.indexOf('מי חמצן') > -1) {
        return 'מי חמצן 3% (H₂O₂) מפרקים עובש קורי עכביש מיידית למים וחמצן, בעוד מיצליום פטרייתי בריא עמיד יותר בפניהם הודות לאנזים קטלאז.';
      }
      return 'לפי פרוטוקול המעבדה: יש לשמור על בידוד המיכל, למדוד לחות יחסית מעל 88% ולהימנע מנפנוף אוויר ליד תאים בריאים.';
    }
  }

  // עדכון מסך מעקב יבול ונצילות BE%
  function updateHarvestScreen() {
    var chamber = getActiveChamber();
    if (!chamber) return;

    var wetInput = document.getElementById('input-wet-weight');
    var dryInput = document.getElementById('input-dry-weight');
    var initSubInput = document.getElementById('input-init-substrate-dry');
    var cumWetInput = document.getElementById('input-cumulative-wet');
    var beScoreEl = document.getElementById('be-calc-score');
    var beGradeEl = document.getElementById('be-grade-badge');
    var activeStrainTag = document.getElementById('ratio-active-strain');
    var waterContentEl = document.getElementById('metric-water-content');
    var shrinkRatioEl = document.getElementById('metric-shrink-ratio');
    var totalHarvestEl = document.getElementById('horizon-total-harvest');

    if (activeStrainTag) {
      activeStrainTag.textContent = 'זן: ' + chamber.strainName;
    }

    var chamberFlushes = state.flushes[chamber.id] || [];
    var totalWet = 0;
    chamberFlushes.forEach(function (f) {
      totalWet += f.wetWeightGrams || 0;
    });

    var currentWet = wetInput ? parseFloat(wetInput.value) || 0 : 480;
    var totalForBe = totalWet > 0 ? totalWet : currentWet;

    if (cumWetInput) cumWetInput.value = String(totalForBe);
    if (initSubInput && chamber.initDrySubstrateGrams) {
      initSubInput.value = String(chamber.initDrySubstrateGrams);
    }
    if (totalHarvestEl) totalHarvestEl.textContent = totalForBe + ' גרם';

    // חישוב BE%
    var initDry = initSubInput ? parseFloat(initSubInput.value) || 500 : 500;
    var bePct = initDry > 0 ? Math.round((totalForBe / initDry) * 100) : 0;

    if (beScoreEl) beScoreEl.textContent = bePct + '%';

    if (beGradeEl) {
      if (bePct >= 100) {
        beGradeEl.textContent = 'נצילות פנומנלית (' + bePct + '%)! המצע הגיע למלוא הפוטנציאל הביולוגי שלו.';
        beGradeEl.style.color = '#52b788';
      } else if (bePct >= 70) {
        beGradeEl.textContent = 'נצילות ביולוגית טובה מאוד (' + bePct + '%). מומלץ להשרות במים (Dunk) לגל נוסף.';
        beGradeEl.style.color = 'var(--primary)';
      } else {
        beGradeEl.textContent = 'נצילות התחלתית (' + bePct + '%). המצע בגל הראשון ועתיד להניב גלים נוספים.';
        beGradeEl.style.color = 'var(--text)';
      }
    }

    // חישוב אחוזי פחת ומשקל יבש
    var dryVal = dryInput ? parseFloat(dryInput.value) || 0 : 0;
    if (currentWet > 0 && dryVal > 0) {
      var waterPct = (((currentWet - dryVal) / currentWet) * 100).toFixed(1);
      var ratio = (currentWet / dryVal).toFixed(1);
      if (waterContentEl) waterContentEl.textContent = waterPct + '%';
      if (shrinkRatioEl) shrinkRatioEl.textContent = ratio + ' : 1';
    }

    renderFlushHorizonColumns(chamber.id);
  }

  // ציור עמודות היסטוריית גלי פריחה
  function renderFlushHorizonColumns(chamberId) {
    var container = document.getElementById('flush-columns-container');
    if (!container) return;

    while (container.firstChild) {
      container.removeChild(container.firstChild);
    }

    var recorded = state.flushes[chamberId] || [];
    var maxDisplayWeight = 600;

    for (var wave = 1; wave <= 4; wave++) {
      var flushData = null;
      for (var f = 0; f < recorded.length; f++) {
        if (recorded[f].flushNumber === wave) {
          flushData = recorded[f];
          break;
        }
      }

      var col = document.createElement('div');
      col.className = 'flush-col' + (wave === 1 ? ' is-active-wave' : '');

      var bar = document.createElement('div');
      bar.className = 'flush-col-bar';

      var weight = flushData ? flushData.wetWeightGrams : (wave === 1 ? 480 : 0);
      var barHeight = weight > 0 ? Math.min(130, Math.max(20, Math.round((weight / maxDisplayWeight) * 120))) : 8;
      bar.style.height = barHeight + 'px';
      if (weight === 0) {
        bar.style.background = '#252e25';
      }

      var info = document.createElement('div');
      info.className = 'flush-col-info';

      var title = document.createElement('span');
      title.className = 'col-flush-title';
      title.textContent = 'גל #' + wave;

      var weightLabel = document.createElement('span');
      weightLabel.className = 'col-flush-weight mono';
      weightLabel.textContent = weight > 0 ? weight + 'g' : '—';

      var dateLabel = document.createElement('span');
      dateLabel.className = 'col-flush-date';
      dateLabel.textContent = weight > 0 ? (flushData ? flushData.harvestDate : 'היום') : 'ממתין';

      info.appendChild(title);
      info.appendChild(weightLabel);
      info.appendChild(dateLabel);

      col.appendChild(bar);
      col.appendChild(info);
      container.appendChild(col);
    }
  }

  // אתחול אירועי מסך קציר
  function initHarvestEvents() {
    var wetInput = document.getElementById('input-wet-weight');
    var dryInput = document.getElementById('input-dry-weight');
    var initSubInput = document.getElementById('input-init-substrate-dry');
    var cumWetInput = document.getElementById('input-cumulative-wet');

    if (wetInput) {
      wetInput.addEventListener('input', function () {
        var wet = parseFloat(wetInput.value) || 0;
        if (dryInput && wet > 0) {
          dryInput.value = String(Math.round(wet * 0.092));
        }
        updateHarvestScreen();
      });
    }

    if (dryInput) {
      dryInput.addEventListener('input', function () {
        updateHarvestScreen();
      });
    }

    if (initSubInput) {
      initSubInput.addEventListener('input', function () {
        updateHarvestScreen();
      });
    }

    if (cumWetInput) {
      cumWetInput.addEventListener('input', function () {
        updateHarvestScreen();
      });
    }

    // סגירת גל נוכחי והכנה לטבילה
    var closeFlushBtn = document.getElementById('btn-close-flush-dunk');
    if (closeFlushBtn) {
      closeFlushBtn.addEventListener('click', function () {
        var chamber = getActiveChamber();
        if (!chamber) return;

        var wetVal = wetInput ? parseFloat(wetInput.value) || 480 : 480;
        var dryVal = dryInput ? parseFloat(dryInput.value) || 44 : 44;

        if (!state.flushes[chamber.id]) {
          state.flushes[chamber.id] = [];
        }

        var nextFlushNum = state.flushes[chamber.id].length + 1;
        state.flushes[chamber.id].push({
          flushNumber: nextFlushNum,
          harvestDate: new Date().toISOString().slice(0, 10),
          wetWeightGrams: wetVal,
          dryWeightGrams: dryVal,
          isCompleted: true
        });

        chamber.currentStageHeb = 'השריה במים (Dunking 12h)';
        saveState(state);
        updateHarvestScreen();
        renderIncubatorRack();

        showToast('גל #' + nextFlushNum + ' נסגר בהצלחה! התחל השקיית טבילה של 12 שעות לקראת הגל הבא.');
      });
    }
  }

  // מודאל הוספת תא חדש
  function initModalEvents() {
    var modal = document.getElementById('modal-new-chamber');
    var openBtn = document.getElementById('btn-quick-new-chamber');
    var openEmergencyBtn = document.getElementById('btn-emergency-inspect');
    var closeBtn = document.getElementById('btn-close-new-modal');
    var cancelBtn = document.getElementById('btn-cancel-new-chamber');
    var form = document.getElementById('form-new-chamber');

    function openModal() {
      if (!modal) return;
      modal.style.display = 'flex';
      var nameInput = document.getElementById('new-chamber-name');
      var dateInput = document.getElementById('new-inoc-date');
      if (dateInput) {
        dateInput.value = new Date().toISOString().slice(0, 10);
      }
      if (nameInput) {
        nameInput.value = 'אמבט מונטוב #' + (state.chambers.length + 1);
        nameInput.focus();
      }
    }

    function closeModal() {
      if (!modal) return;
      modal.style.display = 'none';
    }

    if (openBtn) openBtn.addEventListener('click', openModal);
    if (openEmergencyBtn) openEmergencyBtn.addEventListener('click', openModal);
    if (closeBtn) closeBtn.addEventListener('click', closeModal);
    if (cancelBtn) cancelBtn.addEventListener('click', closeModal);

    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var nameVal = document.getElementById('new-chamber-name').value.trim();
        var strainSelect = document.getElementById('new-chamber-strain');
        var methodSelect = document.getElementById('new-chamber-method');
        var dryWeightVal = parseFloat(document.getElementById('new-dry-substrate-weight').value) || 500;
        var inocDateVal = document.getElementById('new-inoc-date').value || new Date().toISOString().slice(0, 10);

        if (!nameVal) {
          showToast('יש להזין שם תא גידול.');
          return;
        }

        var strainText = strainSelect.options[strainSelect.selectedIndex].text;
        var methodText = methodSelect.options[methodSelect.selectedIndex].text;

        var newChamber = {
          id: 'CH-' + Date.now().toString().slice(-4),
          name: nameVal,
          strainId: strainSelect.value,
          strainName: strainText,
          substrateType: methodSelect.value,
          substrateMethodHeb: methodText,
          inoculationDate: inocDateVal,
          currentStage: 'incubation',
          currentStageHeb: 'הדגרה בחושך',
          cycleDay: 1,
          colonizationPct: 5,
          targetTempMin: 22.0,
          targetTempMax: 25.0,
          targetHumidityMin: 85,
          isQuarantined: false,
          initDrySubstrateGrams: dryWeightVal,
          notes: 'מחזור חדש החל - שמירה על חושך וסטריליות.'
        };

        state.chambers.unshift(newChamber);
        state.activeChamberId = newChamber.id;
        saveState(state);

        updateTacticalHeaderStats();
        syncChamberSelectors();
        renderIncubatorRack();
        updateMacroInspectionCard();
        updateHarvestScreen();

        closeModal();
        showToast('מחזור גידול חדש נוצר עבור ' + newChamber.name);
      });
    }
  }

  // סינון מדפים
  function initFilterChips() {
    var chips = document.querySelectorAll('.filter-chips-group .chip');
    chips.forEach(function (chip) {
      chip.addEventListener('click', function () {
        chips.forEach(function (c) { c.classList.remove('is-active'); });
        chip.classList.add('is-active');
        var filter = chip.getAttribute('data-filter');
        renderIncubatorRack(filter);
      });
    });
  }

  // אתחול כולל בעליית הדף
  function initApp() {
    // קישור כפתורי ניווט בציר המעבדה
    var navButtons = document.querySelectorAll('.spindle-node');
    navButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var target = btn.getAttribute('data-target');
        if (target) navigateToScreen(target);
      });
    });

    // קישור שינוי בסלקטורים
    var macroSelect = document.getElementById('macro-chamber-select');
    var logSelect = document.getElementById('log-chamber-select');
    var harvestSelect = document.getElementById('harvest-chamber-select');

    [macroSelect, logSelect, harvestSelect].forEach(function (sel) {
      if (!sel) return;
      sel.addEventListener('change', function () {
        selectChamber(sel.value);
      });
    });

    // בדיקת זמינות סביבת בינה מלאכותית
    var networkModePill = document.getElementById('network-mode-pill');
    if (networkModePill) {
      if (window.SuperAgentAI && typeof window.SuperAgentAI.ask === 'function') {
        networkModePill.textContent = 'מנוע AI פעיל (Preview Bridge)';
        networkModePill.style.color = '#52b788';
      } else {
        networkModePill.textContent = 'מצב אופליין מקומי ומאובטח';
      }
    }

    updateTacticalHeaderStats();
    syncChamberSelectors();
    renderIncubatorRack('all');
    updateMacroInspectionCard();
    updateQuarantineBanner();
    initClimateLogEvents();
    initAdvisorEvents();
    initHarvestEvents();
    initModalEvents();
    initFilterChips();
    updateHarvestScreen();
  }

  // הרצה כשה-DOM מוכן
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }

})();