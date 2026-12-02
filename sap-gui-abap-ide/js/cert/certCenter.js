import { COURSES, SYNTAX_REFERENCE, CODING_EXERCISES, QUESTION_BANK } from './curriculum.js';
import { AbapExecutionController } from '../engine/runtime.js';

/**
 * ABAP CLOUD CERTIFICATION PREPARATION CENTRE.
 * Provides Course Dashboard (4 courses / 29 units), Searchable Syntax Reference,
 * Auto-Graded Hands-on Exercises, Original Practice Question Bank, Timed Mock Exams,
 * Persistent Progress Tracking, and Revision Centre.
 */
export function createCertCenter({ state, localDb, rapEngine, cdsEngine, saveWorkspace, openSapDialog, closeDialog, openProgramInMode, setStatus, escapeHtml }) {
  if (!state.certProgress) {
    state.certProgress = {
      completedUnits: [],
      exercisesAttempted: [],
      exercisesPassed: [],
      missedQuestionIds: [],
      mockHistory: [],
    };
  }

  let activeTab = 'courses';
  let activeCourseId = 'C1';
  let syntaxQuery = '';
  let syntaxCat = 'ALL';
  let activeExerciseId = CODING_EXERCISES[0].id;
  let mockSession = null;
  let mockTimerId = null;

  function openCertCenter(initialTab = 'courses') {
    activeTab = initialTab;
    renderModal();
  }

  function renderModal() {
    const wrap = document.createElement('div');
    wrap.style.minHeight = '420px';

    const prog = state.certProgress;
    const totalUnits = COURSES.reduce((s, c) => s + c.units.length, 0);
    const pctUnits = Math.round((prog.completedUnits.length / totalUnits) * 100);

    wrap.innerHTML = `
      <div style="display:flex; flex-wrap:wrap; gap:4px; margin-bottom:10px; padding-bottom:6px; border-bottom:1px solid #9ab0c8">
        <button type="button" class="sap-btn ${activeTab === 'courses' ? 'sap-btn-primary' : ''}" data-ctab="courses">📚 Courses (${prog.completedUnits.length}/${totalUnits})</button>
        <button type="button" class="sap-btn ${activeTab === 'syntax' ? 'sap-btn-primary' : ''}" data-ctab="syntax">📖 Syntax Reference</button>
        <button type="button" class="sap-btn ${activeTab === 'exercises' ? 'sap-btn-primary' : ''}" data-ctab="exercises">💻 Exercises (${prog.exercisesPassed.length}/${CODING_EXERCISES.length})</button>
        <button type="button" class="sap-btn ${activeTab === 'mock' ? 'sap-btn-primary' : ''}" data-ctab="mock">⏱ Timed Mock Exams</button>
        <button type="button" class="sap-btn ${activeTab === 'revision' ? 'sap-btn-primary' : ''}" data-ctab="revision">🔁 Revision (${prog.missedQuestionIds.length})</button>
        <button type="button" class="sap-btn ${activeTab === 'progress' ? 'sap-btn-primary' : ''}" data-ctab="progress">📊 Progress (${pctUnits}%)</button>
      </div>
      <div id="cert-tab-body"></div>
    `;

    wrap.querySelectorAll('[data-ctab]').forEach((b) =>
      b.addEventListener('click', () => {
        activeTab = b.dataset.ctab;
        renderModal();
      })
    );

    const body = wrap.querySelector('#cert-tab-body');
    if (activeTab === 'courses') renderCoursesTab(body);
    else if (activeTab === 'syntax') renderSyntaxTab(body);
    else if (activeTab === 'exercises') renderExercisesTab(body);
    else if (activeTab === 'mock') renderMockTab(body);
    else if (activeTab === 'revision') renderRevisionTab(body);
    else if (activeTab === 'progress') renderProgressTab(body);

    openSapDialog('ABAP CLOUD CERTIFICATION PREPARATION CENTRE (Local Offline Environment)', wrap, [
      {
        label: 'Close',
        primary: true,
        onClick: () => {
          if (mockTimerId) clearInterval(mockTimerId);
          closeDialog();
        },
      },
    ]);
  }

  function renderCoursesTab(body) {
    const course = COURSES.find((c) => c.id === activeCourseId) || COURSES[0];
    body.innerHTML = `
      <div style="display:flex; gap:4px; margin-bottom:8px; flex-wrap:wrap">
        ${COURSES.map((c) => `<button type="button" class="mini-btn" style="${c.id === activeCourseId ? 'background:#f5d07a; font-weight:700' : ''}" data-cid="${c.id}">${escapeHtml(c.id)}: ${escapeHtml(c.title.split(':')[1])}</button>`).join('')}
      </div>
      <div style="font-weight:700; margin-bottom:6px">${escapeHtml(course.title)} (${course.units.length} Units)</div>
      <div style="max-height:330px; overflow:auto">
        ${course.units
          .map((u) => {
            const done = state.certProgress.completedUnits.includes(u.id);
            return `<div style="border:1px solid #a8bdd4; background:#ffffff; padding:8px; margin-bottom:6px">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:8px">
                <label style="cursor:pointer; font-weight:700">
                  <input type="checkbox" data-unit-done="${u.id}" ${done ? 'checked' : ''}> ${escapeHtml(u.title)}
                </label>
                ${u.exampleCode ? `<button type="button" class="mini-btn" data-open-ex="${u.id}">Open ABAP Cloud Example</button>` : ''}
              </div>
              <p style="margin:4px 0; color:#2b3e52">${escapeHtml(u.summary)}</p>
              <div style="font-size:11px; color:#4f647a"><strong>Topics:</strong> ${u.topics.map(escapeHtml).join(' • ')}</div>
            </div>`;
          })
          .join('')}
      </div>
    `;

    body.querySelectorAll('[data-cid]').forEach((b) =>
      b.addEventListener('click', () => {
        activeCourseId = b.dataset.cid;
        renderModal();
      })
    );
    body.querySelectorAll('[data-unit-done]').forEach((cb) =>
      cb.addEventListener('change', () => {
        const id = cb.dataset.unitDone;
        const arr = state.certProgress.completedUnits;
        if (cb.checked && !arr.includes(id)) arr.push(id);
        else if (!cb.checked) state.certProgress.completedUnits = arr.filter((x) => x !== id);
        saveWorkspace(state);
        renderModal();
      })
    );
    body.querySelectorAll('[data-open-ex]').forEach((b) =>
      b.addEventListener('click', () => {
        const u = course.units.find((x) => x.id === b.dataset.openEx);
        if (u && u.exampleCode) {
          closeDialog();
          openProgramInMode({
            name: u.exampleName,
            description: u.title,
            code: u.exampleCode,
            languageMode: 'ABAP_CLOUD',
            package: 'ZCERT_CLOUD',
          });
        }
      })
    );
  }

  function renderSyntaxTab(body) {
    const cats = ['ALL', 'ABAP Cloud', 'Classic ABAP', 'ABAP SQL', 'CDS', 'RAP', 'OOP', 'Dictionary', 'Clean Core'];
    const filtered = SYNTAX_REFERENCE.filter(
      (s) =>
        (syntaxCat === 'ALL' || s.category === syntaxCat) &&
        (!syntaxQuery ||
          s.construct.toLowerCase().includes(syntaxQuery.toLowerCase()) ||
          s.purpose.toLowerCase().includes(syntaxQuery.toLowerCase()))
    );

    body.innerHTML = `
      <div style="display:flex; gap:6px; margin-bottom:8px">
        <input id="syn-q" value="${escapeHtml(syntaxQuery)}" placeholder="Search ABAP syntax (e.g. FINAL, CDS, EML, C1)..." style="flex:1; height:22px">
        <select id="syn-cat" style="height:22px">
          ${cats.map((c) => `<option value="${c}" ${c === syntaxCat ? 'selected' : ''}>${c}</option>`).join('')}
        </select>
      </div>
      <div style="max-height:330px; overflow:auto">
        ${filtered
          .map(
            (s) => `<div style="border:1px solid #a8bdd4; background:#fff; padding:8px; margin-bottom:6px">
            <div style="display:flex; justify-content:space-between"><strong>${escapeHtml(s.construct)}</strong><span class="sap-state-badge">${escapeHtml(s.category)}</span></div>
            <p style="margin:4px 0">${escapeHtml(s.purpose)}</p>
            <pre style="margin:4px 0; padding:5px; background:#f2f6fb; font-family:var(--sap-mono); font-size:11px">${escapeHtml(s.syntax)}</pre>
            <div style="font-size:11px"><strong>Valid:</strong> <code>${escapeHtml(s.valid)}</code> | <strong>Invalid:</strong> <code>${escapeHtml(s.invalid)}</code></div>
            <div style="font-size:11px; color:#8f2424"><strong>Common Error:</strong> ${escapeHtml(s.errors)}</div>
          </div>`
          )
          .join('')}
      </div>
    `;
    body.querySelector('#syn-q').addEventListener('input', (e) => {
      syntaxQuery = e.target.value;
      renderSyntaxTab(body);
    });
    body.querySelector('#syn-cat').addEventListener('change', (e) => {
      syntaxCat = e.target.value;
      renderSyntaxTab(body);
    });
  }

  function renderExercisesTab(body) {
    const ex = CODING_EXERCISES.find((e) => e.id === activeExerciseId) || CODING_EXERCISES[0];
    const attempted = state.certProgress.exercisesAttempted.includes(ex.id);
    const passed = state.certProgress.exercisesPassed.includes(ex.id);

    body.innerHTML = `
      <div style="display:flex; gap:6px; margin-bottom:8px; align-items:center">
        <select id="ex-sel" style="flex:1; height:22px">
          ${CODING_EXERCISES.map((e) => `<option value="${e.id}" ${e.id === ex.id ? 'selected' : ''}>[${e.difficulty}] ${e.title} ${state.certProgress.exercisesPassed.includes(e.id) ? '✔' : ''}</option>`).join('')}
        </select>
        <span class="sap-state-badge ${passed ? 'active' : 'inactive'}">${passed ? 'Passed' : attempted ? 'Attempted' : 'Not Attempted'}</span>
      </div>
      <div style="margin-bottom:6px"><strong>Objective:</strong> ${escapeHtml(ex.objective)}</div>
      <textarea id="ex-code" rows="10" style="width:100%; font-family:var(--sap-mono); font-size:11.5px">${escapeHtml(ex.starterCode)}</textarea>
      <div style="display:flex; gap:6px; margin-top:6px">
        <button type="button" class="sap-btn sap-btn-primary" id="ex-grade">▶ Run &amp; Auto-Grade</button>
        <button type="button" class="sap-btn" id="ex-reveal" ${!attempted ? 'disabled title="Attempt the exercise before revealing the solution"' : ''}>Reveal Solution</button>
      </div>
      <div id="ex-feedback" style="margin-top:8px"></div>
    `;

    body.querySelector('#ex-sel').addEventListener('change', (e) => {
      activeExerciseId = e.target.value;
      renderModal();
    });

    body.querySelector('#ex-grade').addEventListener('click', () => {
      const userCode = body.querySelector('#ex-code').value;
      if (!state.certProgress.exercisesAttempted.includes(ex.id)) state.certProgress.exercisesAttempted.push(ex.id);

      const ctrl = new AbapExecutionController({
        source: userCode,
        programName: ex.id,
        languageMode: ex.languageMode,
        localDb,
        dictionary: state.dictionary,
        rapEngine,
        cdsEngine,
      });
      const snap = ctrl.runToCompletion();
      const outText = snap.outputLines.map((l) => l.text).join('\n');
      const missingReq = (ex.mustContain || []).filter((kw) => !userCode.toUpperCase().includes(kw.toUpperCase()));
      const ok = !snap.error && outText.includes(ex.expectedSubstring) && missingReq.length === 0;

      if (ok && !state.certProgress.exercisesPassed.includes(ex.id)) {
        state.certProgress.exercisesPassed.push(ex.id);
      }
      saveWorkspace(state);

      body.querySelector('#ex-reveal').disabled = false;
      body.querySelector('#ex-feedback').innerHTML = ok
        ? `<div style="padding:6px; background:#e3f5e8; border:1px solid #4f9e66; color:#11662c"><strong>✔ PASSED!</strong> Output matched "${escapeHtml(ex.expectedSubstring)}".<pre style="margin:4px 0 0">${escapeHtml(outText)}</pre></div>`
        : `<div style="padding:6px; background:#fdecec; border:1px solid #c66; color:#9e1111"><strong>✖ NOT YET PASSED.</strong> ${
            snap.error
              ? `Error (Line ${snap.error.line}): ${escapeHtml(snap.error.message)}`
              : missingReq.length
              ? `Missing required construct(s): ${missingReq.join(', ')}`
              : `Expected output containing "${escapeHtml(ex.expectedSubstring)}", got "${escapeHtml(outText || '(empty)')}"`
          }</div>`;
    });

    body.querySelector('#ex-reveal').addEventListener('click', () => {
      body.querySelector('#ex-feedback').innerHTML = `<div style="padding:6px; background:#fff; border:1px solid #8ea3bc"><strong>Reference Solution:</strong><pre style="margin:4px 0 0; font-family:var(--sap-mono); font-size:11px">${escapeHtml(ex.solution)}</pre></div>`;
    });
  }

  function renderMockTab(body) {
    if (!mockSession) {
      body.innerHTML = `
        <p style="margin-top:0; color:#3b4d61"><em>Disclaimer: Original practice questions created for local study — not official SAP certification exam questions or official exam weightings.</em></p>
        <div class="sap-form-row"><label>Question Count</label><input id="mk-cnt" type="number" min="5" max="${QUESTION_BANK.length}" value="10"></div>
        <div class="sap-form-row"><label>Time Limit (minutes)</label><input id="mk-min" type="number" min="2" max="90" value="15"></div>
        <button type="button" class="sap-btn sap-btn-primary" id="mk-start">Start Timed Mock Examination</button>
      `;
      body.querySelector('#mk-start').addEventListener('click', () => {
        const cnt = Math.max(3, Math.min(QUESTION_BANK.length, Number(body.querySelector('#mk-cnt').value) || 10));
        const mins = Math.max(1, Number(body.querySelector('#mk-min').value) || 15);
        const shuffled = [...QUESTION_BANK].sort(() => Math.random() - 0.5).slice(0, cnt);
        mockSession = {
          questions: shuffled,
          answers: {},
          flagged: new Set(),
          index: 0,
          remainingSec: mins * 60,
          submitted: false,
          scoreReport: null,
        };
        if (mockTimerId) clearInterval(mockTimerId);
        mockTimerId = setInterval(() => {
          if (!mockSession || mockSession.submitted) return clearInterval(mockTimerId);
          mockSession.remainingSec--;
          const tEl = document.getElementById('mk-timer');
          if (tEl) tEl.textContent = formatSec(mockSession.remainingSec);
          if (mockSession.remainingSec <= 0) submitMock();
        }, 1000);
        renderModal();
      });
      return;
    }

    if (mockSession.submitted) {
      const rep = mockSession.scoreReport;
      body.innerHTML = `
        <div style="padding:8px; background:#e5eef8; border:1px solid #8ea3bc; margin-bottom:8px">
          <strong>Mock Exam Result: ${rep.correct} / ${rep.total} (${rep.pct}%)</strong>
          <div style="font-size:11px; margin-top:4px">Topic Breakdown: ${Object.entries(rep.byCourse)
            .map(([c, s]) => `${c}: ${s.ok}/${s.tot}`)
            .join(' | ')}</div>
        </div>
        <div style="max-height:240px; overflow:auto">
          ${rep.details
            .map(
              (d) => `<div style="border-bottom:1px solid #d5e0ec; padding:5px 0">
              <strong>${d.isCorrect ? '✔' : '✖'} [${d.q.course}/${d.q.unit}]</strong> ${escapeHtml(d.q.prompt)}
              <div style="font-size:11px; color:#2b4a69">${escapeHtml(d.q.explanation)}</div>
            </div>`
            )
            .join('')}
        </div>
        <button type="button" class="sap-btn sap-btn-primary" id="mk-new" style="margin-top:8px">Start Another Mock Exam</button>
      `;
      body.querySelector('#mk-new').addEventListener('click', () => {
        mockSession = null;
        renderModal();
      });
      return;
    }

    const q = mockSession.questions[mockSession.index];
    const picked = mockSession.answers[q.id] || [];
    body.innerHTML = `
      <div style="display:flex; justify-content:space-between; margin-bottom:6px; font-weight:700">
        <span>Question ${mockSession.index + 1} of ${mockSession.questions.length} [${q.course}/${q.unit} • ${q.difficulty}]</span>
        <span>⏱ <span id="mk-timer">${formatSec(mockSession.remainingSec)}</span></span>
      </div>
      <div style="background:#fff; border:1px solid #9ab0c8; padding:10px; margin-bottom:8px">
        <p style="margin:0 0 8px; font-weight:700">${escapeHtml(q.prompt)}</p>
        ${q.options
          .map(
            (opt, idx) => `<label style="display:block; margin:4px 0; cursor:pointer">
            <input type="${q.type === 'multi' ? 'checkbox' : 'radio'}" name="mk-opt" value="${idx}" ${picked.includes(idx) ? 'checked' : ''}>
            ${escapeHtml(opt)}
          </label>`
          )
          .join('')}
      </div>
      <div style="display:flex; justify-content:space-between; gap:6px">
        <div>
          <button type="button" class="sap-btn" id="mk-prev" ${mockSession.index === 0 ? 'disabled' : ''}>◀ Prev</button>
          <button type="button" class="sap-btn" id="mk-next" ${mockSession.index === mockSession.questions.length - 1 ? 'disabled' : ''}>Next ▶</button>
          <button type="button" class="sap-btn" id="mk-flag">${mockSession.flagged.has(q.id) ? '★ Flagged' : '☆ Mark for Review'}</button>
        </div>
        <button type="button" class="sap-btn sap-btn-primary" id="mk-submit">Submit Exam</button>
      </div>
    `;

    body.querySelectorAll('input[name="mk-opt"]').forEach((inp) => {
      inp.addEventListener('change', () => {
        const checked = [...body.querySelectorAll('input[name="mk-opt"]:checked')].map((x) => Number(x.value));
        mockSession.answers[q.id] = checked;
      });
    });
    body.querySelector('#mk-prev')?.addEventListener('click', () => { mockSession.index--; renderModal(); });
    body.querySelector('#mk-next')?.addEventListener('click', () => { mockSession.index++; renderModal(); });
    body.querySelector('#mk-flag')?.addEventListener('click', () => {
      if (mockSession.flagged.has(q.id)) mockSession.flagged.delete(q.id);
      else mockSession.flagged.add(q.id);
      renderModal();
    });
    body.querySelector('#mk-submit')?.addEventListener('click', submitMock);
  }

  function submitMock() {
    if (!mockSession || mockSession.submitted) return;
    if (mockTimerId) clearInterval(mockTimerId);
    let correct = 0;
    const byCourse = {};
    const details = [];
    for (const q of mockSession.questions) {
      const userAns = (mockSession.answers[q.id] || []).slice().sort().join(',');
      const rightAns = q.answer.slice().sort().join(',');
      const isCorrect = userAns === rightAns;
      if (isCorrect) {
        correct++;
        state.certProgress.missedQuestionIds = state.certProgress.missedQuestionIds.filter((id) => id !== q.id);
      } else if (!state.certProgress.missedQuestionIds.includes(q.id)) {
        state.certProgress.missedQuestionIds.push(q.id);
      }
      if (!byCourse[q.course]) byCourse[q.course] = { ok: 0, tot: 0 };
      byCourse[q.course].tot++;
      if (isCorrect) byCourse[q.course].ok++;
      details.push({ q, isCorrect });
    }
    const pct = Math.round((correct / mockSession.questions.length) * 100);
    mockSession.submitted = true;
    mockSession.scoreReport = { correct, total: mockSession.questions.length, pct, byCourse, details };
    state.certProgress.mockHistory.unshift({ date: new Date().toLocaleString(), score: `${correct}/${mockSession.questions.length}`, pct });
    saveWorkspace(state);
    renderModal();
  }

  function renderRevisionTab(body) {
    const missed = QUESTION_BANK.filter((q) => state.certProgress.missedQuestionIds.includes(q.id));
    body.innerHTML =
      missed.length === 0
        ? '<p>No weak/missed topics recorded yet! Take a Timed Mock Exam or attempt exercises to populate personalized revision items.</p>'
        : missed
            .map(
              (q) => `<div style="border:1px solid #d4a3a3; background:#fff; padding:8px; margin-bottom:6px">
              <strong>[${q.course}/${q.unit}] ${escapeHtml(q.prompt)}</strong>
              <p style="margin:4px 0; color:#11662c"><strong>Correct Answer:</strong> ${q.answer.map((i) => escapeHtml(q.options[i])).join(', ')}</p>
              <p style="margin:0; font-size:11.5px">${escapeHtml(q.explanation)}</p>
            </div>`
            )
            .join('');
  }

  function renderProgressTab(body) {
    const p = state.certProgress;
    const totalUnits = COURSES.reduce((s, c) => s + c.units.length, 0);
    body.innerHTML = `
      <table class="sap-table" style="margin-bottom:8px">
        <tbody>
          <tr><td><strong>Curriculum Units Completed</strong></td><td>${p.completedUnits.length} / ${totalUnits}</td></tr>
          <tr><td><strong>Coding Exercises Passed</strong></td><td>${p.exercisesPassed.length} / ${CODING_EXERCISES.length}</td></tr>
          <tr><td><strong>Mock Exams Completed</strong></td><td>${p.mockHistory.length}</td></tr>
          <tr><td><strong>Weak Topics Pending Revision</strong></td><td>${p.missedQuestionIds.length}</td></tr>
        </tbody>
      </table>
      ${
        p.mockHistory.length > 0
          ? `<strong>Recent Mock Exam Scores:</strong><table class="sap-table" style="margin-top:4px"><thead><tr><th>Date</th><th>Score</th><th>%</th></tr></thead><tbody>${p.mockHistory
              .slice(0, 8)
              .map((m) => `<tr><td>${escapeHtml(m.date)}</td><td>${escapeHtml(m.score)}</td><td>${m.pct}%</td></tr>`)
              .join('')}</tbody></table>`
          : ''
      }
    `;
  }

  return { openCertCenter };
}

function formatSec(s) {
  const m = Math.max(0, Math.floor(s / 60));
  const sec = Math.max(0, s % 60);
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}
