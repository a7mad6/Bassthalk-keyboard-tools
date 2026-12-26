// ==UserScript==
// @name         Bassthalk-keyboard-tools
// @namespace    local.bassthalk.helper
// @version      1.10.1
// @description  Answer Bassthalk questions from the keyboard — no mouse, no scrolling to التالي
// @match        https://bassthalk.com/*
// @match        https://www.bassthalk.com/*
// @grant        none
// @run-at       document-idle
// @updateURL    https://raw.githubusercontent.com/a7mad6/bassthalk-keyboard-tools/main/bassthalk-keyboard-tools.user.js
// @downloadURL  https://raw.githubusercontent.com/a7mad6/bassthalk-keyboard-tools/main/bassthalk-keyboard-tools.user.js
// ==/UserScript==

(() => {
  'use strict';

  const LETTERS = ['A', 'B', 'C', 'D'];
  const ARABIC  = { A: 'أ', B: 'ب', C: 'ج', D: 'د' };
  const DIGITS  = { Digit1: 'A', Digit2: 'B', Digit3: 'C', Digit4: 'D',
                    Numpad1: 'A', Numpad2: 'B', Numpad3: 'C', Numpad4: 'D' };
  const WAIT_MS = 100;
  const BASE_DPR_KEY = 'bth-base-dpr';
  const FLAG_KEY_PREFIX = 'bth-flags-';
  const AUTOSKIP_KEY = 'bth-autoskip';
  const FEEDBACK_WAIT_MS = 100;
  const HELP_OPEN_KEY = 'bth-help-open';   // NEW

  let keyboardOn = false;
  let busy = false;
  let operationToken = 0;
  const sleepWaiters = new Set();
  let currentExamId = null;
  let flagStore = {};
  let autoSkip = true;
  let helpOpen = false;                     // NEW

  function sleep(ms) {
    return new Promise(resolve => {
      const finish = () => { clearTimeout(timer); sleepWaiters.delete(finish); resolve(); };
      const timer = setTimeout(finish, ms);
      sleepWaiters.add(finish);
    });
  }
  const cancelled = token => token !== operationToken;

  function isExamPage() {
    return !!document.querySelector('a[href*="/exam/"][href*="/questions/"]');
  }

  function detectExamId() {
    const m = location.pathname.match(/\/exam\/(\d+)/);
    return m ? m[1] : null;
  }

  function loadFlags() {
    currentExamId = detectExamId();
    flagStore = {};
    if (currentExamId) {
      try {
        const raw = localStorage.getItem(FLAG_KEY_PREFIX + currentExamId);
        if (raw) flagStore = JSON.parse(raw) || {};
      } catch { flagStore = {}; }
    }
    try {
      const as = localStorage.getItem(AUTOSKIP_KEY);
      if (as === '0') autoSkip = false;
      else if (as === '1') autoSkip = true;
    } catch { /* ignore */ }
  }

  function saveFlags() {
    if (!currentExamId) return;
    try {
      localStorage.setItem(FLAG_KEY_PREFIX + currentExamId, JSON.stringify(flagStore));
    } catch { /* ignore */ }
  }

  function saveAutoSkip() {
    try { localStorage.setItem(AUTOSKIP_KEY, autoSkip ? '1' : '0'); } catch { /* ignore */ }
  }

  function flagEntry(qn) {
    if (qn == null) return { flagged: false, note: '' };
    return flagStore[String(qn)] || { flagged: false, note: '' };
  }

  function setFlag(qn, flagged, note) {
    if (qn == null) return;
    const key = String(qn);
    const cur = flagStore[key] || { flagged: false, note: '' };
    const next = {
      flagged: flagged === undefined ? cur.flagged : !!flagged,
      note: note === undefined ? cur.note : String(note)
    };
    if (!next.flagged && !next.note) delete flagStore[key];
    else flagStore[key] = next;
    saveFlags();
  }

  async function stopAll() {
    operationToken++;
    for (const wake of [...sleepWaiters]) wake();
    busy = false;
    toast('Stopped. All active tasks cancelled.');
    const stop = panel?.querySelector('#bth-stop');
    if (stop) {
      stop.textContent = 'STOPPED';
      setTimeout(() => { if (stop.isConnected) stop.textContent = 'STOP'; }, 1100);
    }
  }

  let currentLayout = 0;
  const layouts = [
    { name: 'A S D F', keys: { KeyA:'A', KeyS:'B', KeyD:'C', KeyF:'D' } },
    { name: 'J K L ;', keys: { KeyJ:'A', KeyK:'B', KeyL:'C', Semicolon:'D' } },
    { name: 'Numbers only', keys: {} }
  ];

  const norm = s => (s || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();

  function questionNumber() {
    const toLatin = v => (v || '').replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
    const cur = document.querySelector('a[aria-current="page"][href*="/questions/"]');
    if (cur) {
      const m = cur.getAttribute('href').match(/\/questions\/(\d+)/);
      if (m) return parseInt(m[1], 10) + 1;
    }
    const nodes = [...document.querySelectorAll('h1,h2,h3,h4,div,p,span')];
    for (const el of nodes) {
      if (el.children.length > 2) continue;
      const text = norm(el.textContent);
      if (/السؤال\s+الحالي/.test(text)) continue;
      const m = toLatin(text).match(/السؤال\s*[:：]?\s*(\d+)/);
      if (m) return Number(m[1]);
    }
    return null;
  }

  function getQuestion() {
    const radios = [...document.querySelectorAll('input[type="radio"][name^="question_"]')];
    if (!radios.length) return null;
    const fieldset = radios[0].closest('fieldset') || radios[0].parentElement?.parentElement;
    const options = {};

    const sorted = [...radios].sort((a, b) => {
      const ai = parseInt((a.id.match(/_(\d+)$/) || [])[1] ?? '0', 10);
      const bi = parseInt((b.id.match(/_(\d+)$/) || [])[1] ?? '0', 10);
      return ai - bi;
    });

    for (const input of sorted) {
      const label = input.id
        ? document.querySelector(`label[for="${CSS.escape(input.id)}"]`)
        : input.parentElement?.querySelector('label');
      let key = null;
      const idm = input.id?.match(/_(\d+)$/);
      if (idm) key = LETTERS[parseInt(idm[1], 10)];
      else {
        const raw = norm(input.value || label?.textContent);
        key = ({ 'أ':'A', 'ا':'A', 'أ.':'A', 'ب':'B', 'ج':'C', 'د':'D',
                 'A':'A', 'B':'B', 'C':'C', 'D':'D' })[raw];
      }
      if (key && label) options[key] = { input, label };
    }
    return { fieldset, options, number: questionNumber(), name: radios[0].name };
  }

  function selected(q) {
    if (!q) return null;
    for (const k of LETTERS) if (q.options[k]?.input.checked) return k;
    return null;
  }

  function nextButton() {
    return [...document.querySelectorAll('button')].find(b => norm(b.textContent) === 'التالي' && !b.disabled);
  }
  function prevButton() {
    return [...document.querySelectorAll('button')].find(b => norm(b.textContent) === 'السابق' && !b.disabled);
  }

  async function waitForQuestion(oldNumber, oldName, token = operationToken) {
    for (let i = 0; i < 80; i++) {
      await sleep(100);
      if (cancelled(token)) return null;
      const q = getQuestion();
      if (q && q.name !== oldName && (oldNumber == null || q.number !== oldNumber)) return q;
    }
    return getQuestion();
  }

  function toast(message) {
    let el = document.getElementById('bth-helper-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'bth-helper-toast';
      el.style.cssText = 'position:fixed;bottom:18px;left:18px;z-index:2147483647;background:#111827;color:white;padding:9px 13px;border:1px solid #38bdf8;border-radius:8px;font:13px sans-serif;box-shadow:0 4px 18px #0006;max-width:80vw;direction:ltr;transform-origin:bottom left';
      document.body.appendChild(el);
      applyUiScale();
    }
    el.textContent = message;
    el.style.display = 'block';
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { el.style.display = 'none'; }, 2200);
  }

  function parseAnswers(value) {
    const result = [];
    for (const ch of (value || '').toUpperCase()) {
      if (/\s|,/.test(ch)) continue;
      if ('1234'.includes(ch)) result.push(LETTERS[Number(ch)-1]);
      else if ('ABCD'.includes(ch)) result.push(ch);
      else if (ch === 'أ' || ch === 'ا') result.push('A');
      else if (ch === 'ب') result.push('B');
      else if (ch === 'ج') result.push('C');
      else if (ch === 'د') result.push('D');
      else if (ch === '-' || ch === '.' || ch === 'X') result.push('-');
    }
    return result;
  }

  function readFeedback() {
    const candidates = [
      ...document.querySelectorAll('.pt-3 [role="status"], .pt-3 [aria-live="polite"]'),
      ...document.querySelectorAll('[role="status"], [aria-live="polite"]')
    ];
    const seen = new Set();
    for (const el of candidates) {
      if (seen.has(el)) continue;
      seen.add(el);
      const text = norm(el.textContent);
      if (!text) continue;
      const cls = el.className || '';
      const isEmerald = /border-emerald-500|bg-emerald-50|dark:bg-emerald-950/.test(cls);
      const isRose    = /border-rose-400|bg-rose-50|dark:bg-rose-950/.test(cls);
      const hasCorrectWord = /(^|\s)صواب(\s|$|؛|:)/.test(text);
      const hasWrongWord   = /(^|\s)خطأ(\s|$|؛|:)/.test(text);
      if (isEmerald || hasCorrectWord) return { verdict: 'correct', text, el };
      if (isRose || hasWrongWord) return { verdict: 'wrong', text, el };
    }
    return null;
  }

  async function waitForFeedback(token = operationToken) {
    const deadline = Date.now() + FEEDBACK_WAIT_MS;
    while (Date.now() < deadline) {
      if (cancelled(token)) return null;
      const fb = readFeedback();
      if (fb) return fb;
      await sleep(120);
    }
    return null;
  }

  function gridSquareFor(number1Based) {
    if (number1Based == null) return null;
    const link = document.querySelector(`a[href*="/questions/${number1Based - 1}"]`);
    if (!link) return null;
    return link.querySelector('div') || link;
  }

  function removeMarker(sq) {
    if (!sq || !sq.isConnected) return;
    const badge = sq.querySelector('.bth-flag-badge');
    if (badge) badge.remove();
    if (sq.dataset.bthFlagOwned === '1') {
      sq.style.outline = '';
      sq.style.outlineOffset = '';
      delete sq.dataset.bthFlagOwned;
    }
  }

  function paintMarker(sq, qn, entry) {
    if (!sq) return;
    sq.dataset.bthFlagOwned = '1';
    if (!sq.style.position || sq.style.position === 'static') sq.style.position = 'relative';
    sq.style.outline = '2px solid #f59e0b';
    sq.style.outlineOffset = '1px';
    if (sq.querySelector('.bth-flag-badge')) return;
    const badge = document.createElement('span');
    badge.className = 'bth-flag-badge';
    badge.textContent = '⚑';
    badge.title = entry.note ? `Flagged: ${entry.note}` : 'Flagged';
    badge.style.cssText = [
      'position:absolute','top:-6px','right:-6px','font-size:11px','line-height:1',
      'color:#f59e0b','background:#111827','border:1px solid #f59e0b','border-radius:50%',
      'width:14px','height:14px','display:flex','align-items:center','justify-content:center',
      'pointer-events:none','z-index:5'
    ].join(';');
    sq.appendChild(badge);
  }

  function paintAllFlagMarkers() {
    document.querySelectorAll('.bth-flag-badge').forEach(b => {
      const sq = b.parentElement;
      const link = sq?.closest('a[href*="/questions/"]');
      const m = link?.getAttribute('href').match(/\/questions\/(\d+)/);
      const qn = m ? parseInt(m[1], 10) + 1 : null;
      if (qn == null || !flagEntry(qn).flagged) removeMarker(sq);
    });
    for (const key of Object.keys(flagStore)) {
      const qn = parseInt(key, 10);
      if (!isFinite(qn)) continue;
      const entry = flagStore[key];
      if (!entry?.flagged) continue;
      const sq = gridSquareFor(qn);
      if (sq) paintMarker(sq, qn, entry);
    }
  }

  function refreshFlagUi() {
    const qn = questionNumber();
    const entry = flagEntry(qn);
    const flagBtn = panel?.querySelector('#bth-flag');
    const noteBox = panel?.querySelector('#bth-note');
    if (flagBtn) {
      flagBtn.textContent = entry.flagged ? `Flag: ON (Q${qn ?? '?'})` : `Flag Q${qn ?? '?'}`;
      flagBtn.style.background = entry.flagged ? '#b45309' : '';
      flagBtn.style.borderColor = entry.flagged ? '#fbbf24' : '';
      flagBtn.title = 'Flag / unflag current question (Alt+Q, Alt+F). Flagged questions are skipped by Compare all.';
    }
    if (noteBox && document.activeElement !== noteBox) {
      noteBox.value = entry.note || '';
    }
    paintAllFlagMarkers();
  }

  function applyAutoSkipUi() {
    const sw = panel?.querySelector('#bth-autoskip');
    if (!sw) return;
    const knob = sw.querySelector('.bth-knob');
    sw.style.background = autoSkip ? '#22c55e' : '#475569';
    sw.style.borderColor = autoSkip ? '#16a34a' : '#64748b';
    if (knob) knob.style.left = autoSkip ? '18px' : '2px';
    sw.title = `Auto skip: ${autoSkip ? 'on' : 'off'} (Alt+S)`;
    sw.setAttribute('aria-checked', autoSkip ? 'true' : 'false');
  }

  function setAutoSkip(on) {
    autoSkip = !!on;
    saveAutoSkip();
    applyAutoSkipUi();
    toast(`Auto skip: ${autoSkip ? 'on' : 'off'}`);
  }

  // NEW: help block toggle
  function applyHelpUi() {
    const help = panel?.querySelector('#bth-help');
    const btn = panel?.querySelector('#bth-helpbtn');
    if (help) help.style.display = helpOpen ? 'block' : 'none';
    if (btn) {
      btn.style.background = helpOpen ? '#0e7490' : '#1f2937';
      btn.style.borderColor = helpOpen ? '#22d3ee' : '#64748b';
      btn.setAttribute('aria-expanded', helpOpen ? 'true' : 'false');
    }
  }

  function setHelpOpen(on) {
    helpOpen = !!on;
    try { localStorage.setItem(HELP_OPEN_KEY, helpOpen ? '1' : '0'); } catch { /* ignore */ }
    applyHelpUi();
  }

  async function answerCurrent(letter, autoAdvance = true, token = operationToken) {
    const q = getQuestion();
    const choice = q?.options[letter];
    if (!choice) return toast(`No option ${ARABIC[letter] || letter} on this question`);
    choice.label.click();
    await sleep(170);
    if (cancelled(token)) return;
    if (!choice.input.checked) choice.input.click();
    toast(`Q${q.number ?? '?'} = ${ARABIC[letter]}`);

    if (isExamPage()) {
      const fb = await waitForFeedback(token);
      if (cancelled(token)) return;
      if (fb && fb.verdict === 'wrong') {
        toast(`✘ Wrong — auto-skip cancelled${q.number ? ` (Q${q.number})` : ''}`);
        return;
      }
    }

    if (autoAdvance && autoSkip && nextButton()) {
      await sleep(230);
      if (cancelled(token)) return;
      const old = q.number, oldName = q.name;
      nextButton().click();
      await waitForQuestion(old, oldName, token);
      refreshFlagUi();
    }
  }

  async function fillSequence(raw, startNumber) {
    if (busy) return;
    const answers = parseAnswers(raw);
    if (!answers.length) return toast('Enter answers first (A-D, 1-4, Arabic letters, or - to skip).');
    busy = true;
    const token = operationToken;
    let filled = 0, skipped = 0, errors = [];
    try {
      for (let i = 0; i < answers.length; i++) {
        if (cancelled(token)) break;
        const q = getQuestion();
        if (!q) { errors.push('Question/options not found'); break; }
        const expectedNumber = startNumber + i;
        if (q.number != null && q.number !== expectedNumber) {
          errors.push(`Stopped: expected Q${expectedNumber}, page shows Q${q.number}`);
          break;
        }
        const answer = answers[i];
        if (answer === '-') skipped++;
        else {
          const choice = q.options[answer];
          if (!choice) { errors.push(`Q${q.number ?? expectedNumber}: option ${answer} missing`); break; }
          choice.label.click();
          await sleep(230);
          if (cancelled(token)) break;
          if (!choice.input.checked) choice.input.click();
          filled++;

          if (isExamPage()) {
            const fb = await waitForFeedback(token);
            if (cancelled(token)) break;
            if (fb && fb.verdict === 'wrong') {
              errors.push(`Q${q.number ?? expectedNumber}: WRONG answer (${answer}) — stopped`);
              break;
            }
          }
        }
        if (i < answers.length - 1) {
          const nb = nextButton();
          if (!nb) { errors.push('Next button unavailable; stopped at last accessible question'); break; }
          const old = q.number, oldName = q.name;
          nb.click();
          await waitForQuestion(old, oldName, token);
          if (cancelled(token)) break;
          await sleep(WAIT_MS);
          refreshFlagUi();
        }
      }
      if (!cancelled(token)) {
        toast(`Fill done: ${filled} answered, ${skipped} skipped${errors.length ? ' — ' + errors[0] : ''}`);
        log(`Fill complete\nAnswered: ${filled}\nSkipped: ${skipped}\n${errors.join('\n')}`);
      }
    } finally { if (token === operationToken) busy = false; }
  }

  async function compareAll(raw, startNumber) {
    if (busy) return;
    const answers = parseAnswers(raw);
    if (!answers.length) return toast('Enter answers first (A-D, 1-4, Arabic letters).');

    busy = true;
    const token = operationToken;
    const startQ = getQuestion()?.number;
    if (startQ == null) { busy = false; return log('No question detected.'); }

    document.querySelectorAll('fieldset').forEach(el => { el.style.outline = ''; });

    let answeredGridIndices = [];
    const gridLinks = [...document.querySelectorAll('a[href*="/exam/"][href*="/questions/"]')];

    for (const link of gridLinks) {
      const match = link.getAttribute('href').match(/\/questions\/(\d+)/);
      if (!match) continue;
      const index = parseInt(match[1], 10);
      if (link.innerHTML.includes('bg-blue-500') || link.innerHTML.includes('bg-blue-400')) {
        answeredGridIndices.push({ link, index });
      }
    }

    answeredGridIndices.sort((a, b) => a.index - b.index);

    if (answeredGridIndices.length === 0) {
      busy = false;
      return log('No answered questions found on the page grid to compare.');
    }

    const mismatches = [];
    let matched = 0, different = 0, unanswered = 0, skipped = 0, flagged = 0;

    try {
      for (const item of answeredGridIndices) {
        if (cancelled(token)) break;
        const expectedNumber = item.index + 1;
        if (flagEntry(expectedNumber).flagged) { flagged++; continue; }

        const oldNumber = getQuestion()?.number;
        const oldName = getQuestion()?.name;
        item.link.click();
        await waitForQuestion(oldNumber, oldName, token);
        if (cancelled(token)) break;
        await sleep(WAIT_MS);

        const q = getQuestion();
        if (!q) continue;

        const arrayIndex = expectedNumber - startNumber;
        const expected = (arrayIndex >= 0 && arrayIndex < answers.length) ? answers[arrayIndex] : null;
        const actual = selected(q);

        if (!expected) { skipped++; continue; }

        if (expected === '-') {
          skipped++;
        } else if (actual === expected) {
          matched++;
          if (q.fieldset) q.fieldset.style.outline = '2px solid #16a34a';
        } else if (!actual) {
          unanswered++;
          mismatches.push(`Q${expectedNumber}: UNANSWERED (expected ${ARABIC[expected]})`);
          if (q.fieldset) q.fieldset.style.outline = '2px solid #eab308';
        } else {
          different++;
          mismatches.push(`Q${expectedNumber}: expected ${ARABIC[expected]}, got ${ARABIC[actual]}`);
          if (q.fieldset) q.fieldset.style.outline = '2px solid #dc2626';
        }
      }

      const summary = `Compare: ✔${matched} ✘${different} ○${unanswered} −${skipped}${flagged ? ` ⚑${flagged}` : ''}`;

      if (!cancelled(token)) {
        log(summary + (mismatches.length
              ? '\n\nMismatches:\n' + mismatches.join('\n')
              : '\n\nAll answered questions match the reference.'));
        toast(summary);

        if (startQ) {
          const returnLink = document.querySelector(`a[href*="/questions/${startQ - 1}"]`);
          if (returnLink) {
            const old = getQuestion()?.number, oldName = getQuestion()?.name;
            returnLink.click();
            await waitForQuestion(old, oldName, token);
          }
        }
      } else {
        log(summary + (mismatches.length ? '\n' + mismatches.join('\n') : ''));
        toast(summary);
      }
    } finally {
      if (token === operationToken) busy = false;
      refreshFlagUi();
    }
  }

  let panel;
  function log(message) {
    const target = panel?.querySelector('#bth-log');
    if (target) target.textContent = message;
    else toast(message);
  }

  function applyUiScale() {
    const dpr = window.devicePixelRatio || 1;
    let base = parseFloat(localStorage.getItem(BASE_DPR_KEY));
    if (!base || !isFinite(base)) {
      base = dpr;
      localStorage.setItem(BASE_DPR_KEY, String(base));
    } else if (dpr < base) {
      base = dpr;
      localStorage.setItem(BASE_DPR_KEY, String(base));
    }
    const scale = Math.max(0.4, Math.min(2.5, base / dpr));
    const targets = [panel, document.getElementById('bth-toggle'), document.getElementById('bth-helper-toast')];
    for (const el of targets) {
      if (!el) continue;
      el.style.transform = `scale(${scale})`;
      el.style.transformOrigin = 'bottom left';
    }
  }

  function buildPanel() {
    if (document.getElementById('bth-panel')) return;
    panel = document.createElement('section');
    panel.id = 'bth-panel';
    panel.dir = 'ltr';
    panel.style.cssText = 'position:fixed;left:14px;bottom:52px;z-index:2147483000;width:330px;max-width:calc(100vw - 28px);padding:10px;background:#111827;color:#f9fafb;border:1px solid #38bdf8;border-radius:10px;font:12.5px/1.4 Arial,sans-serif;box-shadow:0 8px 28px #0008;display:none;box-sizing:border-box;transform-origin:bottom left';

    panel.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:7px">
        <div style="font-weight:700;font-size:13.5px;text-align:left">Bassthalk Keyboard tools</div>
        <div style="display:flex;align-items:center;gap:6px">
          <div id="bth-autoskip" role="switch" aria-checked="true" title="Auto skip: on (Alt+S)" style="position:relative;width:34px;height:18px;border-radius:999px;background:#22c55e;border:1px solid #16a34a;cursor:pointer;box-sizing:border-box;flex:0 0 auto;transition:background .15s ease,border-color .15s ease">
            <span class="bth-knob" style="position:absolute;top:1px;left:18px;width:14px;height:14px;border-radius:50%;background:#fff;box-shadow:0 1px 2px #0006;transition:left .15s ease;pointer-events:none"></span>
          </div>
          <button id="bth-helpbtn" type="button" title="Tutorial (Alt+H)" aria-label="Tutorial" aria-expanded="false" style="width:22px;height:22px;padding:0;border-radius:50%;font-weight:700;cursor:pointer;display:flex;align-items:center;justify-content:center">?</button>
          <button id="bth-stop" title="Stop all active tasks and cancel queues" style="padding:4px 10px;background:#b91c1c;color:white;border:1px solid #f87171;border-radius:6px;font-weight:700;cursor:pointer">STOP</button>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:5px;margin-bottom:6px">
        <button id="bth-kb" style="width:100%;padding:5px">Keyboard: OFF (Alt+K)</button>
        <button id="bth-layout" style="width:100%;padding:5px">Keys: A S D F (Alt+L)</button>
      </div>
      <textarea id="bth-answers" rows="3" placeholder="Answers: ABCD / 1234 / أ ب ج د / - to skip" style="width:100%;box-sizing:border-box;padding:6px;background:#0b1220;color:white;border:1px solid #475569;border-radius:5px"></textarea>
      <div style="margin:5px 0">First question number: <input id="bth-start" type="number" min="1" style="width:58px;padding:2px" value="${questionNumber() ?? 1}"></div>

      <div id="bth-help" style="display:none;margin:0 0 6px;padding:8px;background:#0b1220;border:1px solid #38bdf8;border-radius:6px;font-size:11.5px;line-height:1.55">
        <div style="font-weight:700;color:#38bdf8;margin-bottom:4px">Tutorial — everything this script does</div>
        <table style="width:100%;border-collapse:collapse">
          <tr><td style="padding:1px 4px 1px 0;white-space:nowrap;color:#fbbf24">A / B / C / D</td><td>Answer with that option and advance</td></tr>
          <tr><td style="padding:1px 4px 1px 0;white-space:nowrap;color:#fbbf24">1 – 4</td><td>Answer A–D (works in every layout)</td></tr>
          <tr><td style="padding:1px 4px 1px 0;white-space:nowrap;color:#fbbf24">Space</td><td>Next question (without answering)</td></tr>
          <tr><td style="padding:1px 4px 1px 0;white-space:nowrap;color:#fbbf24">Backspace</td><td>Previous question</td></tr>
          <tr><td style="padding:1px 4px 1px 0;white-space:nowrap;color:#fbbf24">Alt+K</td><td>Toggle keyboard mode on/off</td></tr>
          <tr><td style="padding:1px 4px 1px 0;white-space:nowrap;color:#fbbf24">Alt+L</td><td>Cycle key layout</td></tr>
          <tr><td style="padding:1px 4px 1px 0;white-space:nowrap;color:#fbbf24">Alt+S</td><td>Toggle auto-skip on/off</td></tr>
          <tr><td style="padding:1px 4px 1px 0;white-space:nowrap;color:#fbbf24">Alt+Q / Alt+F</td><td>Flag / unflag current question</td></tr>
          <tr><td style="padding:1px 4px 1px 0;white-space:nowrap;color:#fbbf24">Alt+A</td><td>Show / hide this panel</td></tr>
          <tr><td style="padding:1px 4px 1px 0;white-space:nowrap;color:#fbbf24">Alt+H</td><td>Show / hide this help</td></tr>
        </table>
        <div style="margin-top:6px;font-weight:700;color:#38bdf8">Panel controls</div>
        <div><b>Auto-skip switch:</b> green = answers advance automatically; grey = stay on the question.</div>
        <div><b>Fill sequence:</b> fills a pasted string (e.g. <code>ABCD-AC</code>; <code>-</code> skips).</div>
        <div><b>Compare all:</b> checks answered questions against your string; skips flagged ones.</div>
        <div><b>Flag / note:</b> amber ⚑ on the grid + optional note; survives reloads.</div>
        <div><b>STOP:</b> cancels any running fill / compare.</div>
        <div style="margin-top:4px;color:#94a3b8">Wrong-answer popups cancel auto-skip and leave you on the question. Keyboard mode is off by default (Alt+K).</div>
      </div>

      <div style="display:grid;grid-template-columns:auto 1fr;gap:5px;margin-bottom:5px;align-items:center">
        <button id="bth-flag" title="Flag / unflag current question (Alt+Q, Alt+F). Flagged questions are skipped by Compare all." style="padding:5px 8px;white-space:nowrap">Flag Q?</button>
        <input id="bth-note" type="text" placeholder="Note for this question…" style="width:100%;box-sizing:border-box;padding:4px 6px;background:#0b1220;color:#fff;border:1px solid #475569;border-radius:5px">
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:5px">
        <button id="bth-fill" style="width:100%;padding:6px">Fill sequence</button>
        <button id="bth-compare" title="Compares only answered questions in the grid (skips flagged)" style="width:100%;padding:6px">Compare all</button>
        <button id="bth-clear" style="width:100%;padding:6px">Clear highlight</button>
        <button id="bth-clearflags" title="Remove all flags and notes for this exam" style="width:100%;padding:6px">Clear flags</button>
      </div>
      <pre id="bth-log" style="white-space:pre-wrap;max-height:160px;overflow:auto;margin:7px 0 0;font:11.5px/1.4 monospace"></pre>
      <div style="font-size:10.5px;opacity:.75;margin-top:5px">Alt+K keyboard · Alt+L layout · Alt+S auto-skip · Alt+Q flag · Alt+H tutorial · Alt+A panel</div>`;
    document.body.appendChild(panel);

    panel.querySelectorAll('button').forEach(btn => {
      btn.style.setProperty('border', '1px solid #64748b', 'important');
      btn.style.setProperty('border-radius', '6px', 'important');
      btn.style.setProperty('background', btn.id === 'bth-stop' ? '#b91c1c' : '#1f2937', 'important');
      btn.style.setProperty('color', '#f9fafb', 'important');
      btn.style.setProperty('font', 'inherit', 'important');
      btn.style.setProperty('cursor', 'pointer', 'important');
      btn.style.setProperty('box-sizing', 'border-box', 'important');
      if (btn.id === 'bth-stop') btn.style.setProperty('border-color', '#f87171', 'important');
      if (btn.id === 'bth-helpbtn') {
        btn.style.setProperty('border-radius', '50%', 'important');
        btn.style.setProperty('width', '22px', 'important');
        btn.style.setProperty('height', '22px', 'important');
        btn.style.setProperty('padding', '0', 'important');
        btn.style.setProperty('font-weight', '700', 'important');
      }
    });

    const startField = panel.querySelector('#bth-start');
    startField.style.cssText = 'width:58px;padding:2px 4px;background:#0b1220;color:#fff;border:1px solid #64748b;border-radius:4px;box-sizing:border-box';
    startField.value = String(questionNumber() ?? 1);
    startField.dataset.lastAuto = startField.value;

    panel.querySelector('#bth-stop').onclick = stopAll;
    panel.querySelector('#bth-helpbtn').onclick = () => setHelpOpen(!helpOpen);
    panel.querySelector('#bth-kb').onclick = () => setKeyboard(!keyboardOn);
    panel.querySelector('#bth-layout').onclick = cycleLayout;
    panel.querySelector('#bth-fill').onclick = () => fillSequence(panel.querySelector('#bth-answers').value, Number(panel.querySelector('#bth-start').value) || questionNumber() || 1);
    panel.querySelector('#bth-compare').onclick = () => compareAll(panel.querySelector('#bth-answers').value, Number(panel.querySelector('#bth-start').value) || 1);
    panel.querySelector('#bth-clear').onclick = () => {
      document.querySelectorAll('fieldset').forEach(el => { el.style.outline = ''; });
      log('Highlights cleared.');
    };

    panel.querySelector('#bth-flag').onclick = () => {
      const qn = questionNumber();
      if (qn == null) return toast('No question detected.');
      const cur = flagEntry(qn);
      setFlag(qn, !cur.flagged, cur.note);
      refreshFlagUi();
      toast(cur.flagged ? `Unflagged Q${qn}` : `Flagged Q${qn}`);
    };
    panel.querySelector('#bth-note').addEventListener('input', e => {
      const qn = questionNumber();
      if (qn == null) return;
      const cur = flagEntry(qn);
      setFlag(qn, cur.flagged, e.target.value);
    });

    panel.querySelector('#bth-clearflags').onclick = () => {
      if (!currentExamId) return toast('No exam id in URL — cannot store flags.');
      const count = Object.keys(flagStore).length;
      if (!count) return toast('No flags to clear.');
      if (!confirm(`Clear ${count} flag/note entr${count === 1 ? 'y' : 'ies'} for this exam?`)) return;
      flagStore = {};
      saveFlags();
      document.querySelectorAll('.bth-flag-badge').forEach(b => removeMarker(b.parentElement));
      refreshFlagUi();
      log('Flags and notes cleared for this exam.');
      toast('Flags cleared.');
    };

    const sw = panel.querySelector('#bth-autoskip');
    sw.onclick = () => setAutoSkip(!autoSkip);

    const toggle = document.createElement('button');
    toggle.id = 'bth-toggle';
    toggle.title = 'Show/hide Bassthalk Keyboard tools (Alt+A)';
    toggle.style.cssText = `
      position: fixed; left: 8px; bottom: 8px; z-index: 2147483001;
      width: 24px; height: 24px; border-radius: 50%;
      border: 2px solid rgba(56, 189, 248, 0.4);
      background: rgba(17, 24, 39, 0.2); color: rgba(255, 255, 255, 0.5);
      cursor: pointer; box-shadow: none; box-sizing: border-box;
      transform: scale(1); transform-origin: bottom left;
      display: flex; align-items: center; justify-content: center;
      padding: 0; transition: all 0.2s ease;
    `;
    toggle.innerHTML = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="12" height="12">
        <path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"></path>
      </svg>
    `;
    toggle.onmouseenter = () => {
      toggle.style.background = 'rgba(17, 24, 39, 0.8)';
      toggle.style.borderColor = 'rgba(56, 189, 248, 0.9)';
      toggle.style.color = 'rgba(255, 255, 255, 0.9)';
    };
    toggle.onmouseleave = () => {
      toggle.style.background = 'rgba(17, 24, 39, 0.2)';
      toggle.style.borderColor = 'rgba(56, 189, 248, 0.4)';
      toggle.style.color = 'rgba(255, 255, 255, 0.5)';
    };
    toggle.onclick = () => {
      panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
    };
    document.body.appendChild(toggle);

    applyUiScale();
    applyAutoSkipUi();
    applyHelpUi();
    refreshFlagUi();
  }

  function setKeyboard(on) {
    keyboardOn = on;
    const b = panel?.querySelector('#bth-kb');
    if (b) {
      b.textContent = `Keyboard: ${on ? 'ON' : 'OFF'} (Alt+K)`;
      b.style.background = on ? '#166534' : '';
      b.style.color = on ? 'white' : '';
    }
    toast(`Keyboard mode ${on ? 'ON' : 'OFF'}`);
  }

  function cycleLayout() {
    currentLayout = (currentLayout + 1) % layouts.length;
    const b = panel?.querySelector('#bth-layout');
    if (b) b.textContent = `Keys: ${layouts[currentLayout].name} (Alt+L)`;
    toast(`Keys: ${layouts[currentLayout].name}`);
  }

  function typingInField(target) {
    const tag = target?.tagName?.toLowerCase();
    return tag === 'textarea' || tag === 'select' || target?.isContentEditable ||
      (tag === 'input' && !/^(radio|checkbox|button|submit)$/i.test(target.type));
  }

  document.addEventListener('keydown', async e => {
    if (e.altKey && e.code === 'KeyA') {
      e.preventDefault();
      if (panel) panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
      return;
    }
    if (e.altKey && e.code === 'KeyH') {
      e.preventDefault();
      setHelpOpen(!helpOpen);
      return;
    }
    if (e.altKey && e.code === 'KeyK') { e.preventDefault(); setKeyboard(!keyboardOn); return; }
    if (e.altKey && e.code === 'KeyL') { e.preventDefault(); cycleLayout(); return; }
    if (e.altKey && e.code === 'KeyS') { e.preventDefault(); setAutoSkip(!autoSkip); return; }

    if (e.altKey && (e.code === 'KeyQ' || e.code === 'KeyF')) {
      e.preventDefault();
      const qn = questionNumber();
      if (qn == null) return toast('No question detected.');
      const cur = flagEntry(qn);
      setFlag(qn, !cur.flagged, cur.note);
      refreshFlagUi();
      toast(cur.flagged ? `Unflagged Q${qn}` : `Flagged Q${qn}`);
      return;
    }

    if (!keyboardOn || e.ctrlKey || e.metaKey || e.altKey || typingInField(e.target) || e.repeat) return;

    const letter = layouts[currentLayout].keys[e.code] || DIGITS[e.code];
    if (letter) {
      e.preventDefault();
      if (!busy) {
        busy = true;
        const token = operationToken;
        try { await answerCurrent(letter, true, token); }
        finally { if (!cancelled(token)) busy = false; }
      }
    } else if (e.code === 'Space') {
      e.preventDefault();
      const nb = nextButton();
      if (nb) {
        const old = questionNumber();
        const oldName = getQuestion()?.name;
        const token = operationToken;
        nb.click();
        await waitForQuestion(old, oldName, token);
        refreshFlagUi();
      } else {
        toast('Last question or Next unavailable');
      }
    } else if (e.code === 'Backspace') {
      e.preventDefault();
      const pb = prevButton();
      if (pb) {
        const old = questionNumber();
        const oldName = getQuestion()?.name;
        const token = operationToken;
        pb.click();
        await waitForQuestion(old, oldName, token);
        refreshFlagUi();
      } else {
        toast('First question');
      }
    }
  }, true);

  window.addEventListener('resize', applyUiScale);

  function init() {
    loadFlags();
    try { helpOpen = localStorage.getItem(HELP_OPEN_KEY) === '1'; } catch { helpOpen = false; }
    buildPanel();
    applyUiScale();
    if (!getQuestion()) toast('Helper loaded. Open a homework question to use it.');
  }
  init();

  let lastPath = location.pathname;
  setInterval(() => {
    if (location.pathname !== lastPath) {
      lastPath = location.pathname;
      loadFlags();
      applyAutoSkipUi();
      refreshFlagUi();
    }
    const startField = panel?.querySelector('#bth-start');
    if (startField && document.activeElement !== startField) {
      const current = questionNumber();
      if (current != null && (startField.value === startField.dataset.lastAuto || !startField.value)) {
        startField.value = String(current);
        startField.dataset.lastAuto = startField.value;
      }
    }
    if (!document.getElementById('bth-panel') || !document.getElementById('bth-toggle')) {
      document.getElementById('bth-panel')?.remove();
      document.getElementById('bth-toggle')?.remove();
      panel = null;
      buildPanel();
      applyUiScale();
    }
    refreshFlagUi();
  }, 1200);
})();
