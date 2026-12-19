const resultBox = document.getElementById("resultBox");
const DEFAULT_MOVES = ["Rock", "Paper", "Scissors"];
const NICE_NAMES = [
  "Osiris", "Fire", "Borg", "Nova", "Hydra", "Vortex",
  "Titan", "Eclipse", "Cipher", "Aegis", "Specter", "Zephyr"
];

let currentMoves = [...DEFAULT_MOVES];
let draftMoves = [...DEFAULT_MOVES];
let currentRound = null;
let draggedIndex = null;

const prepareBtn = document.getElementById("prepareBtn");
const roundMeta = document.getElementById("roundMeta");
const movesButtons = document.getElementById("movesButtons");
const battleBanner = document.getElementById("battleBanner");
const verifyPayload = document.getElementById("verifyPayload");
const verifySecret = document.getElementById("verifySecret");
const verifyHmac = document.getElementById("verifyHmac");
const verifyBtn = document.getElementById("verifyBtn");
const output = document.getElementById("output");
const openSettingsBtn = document.getElementById("openSettingsBtn");
const movesList = document.getElementById("movesList");
const addMoveBtn = document.getElementById("addMoveBtn");
const resetDefaultBtn = document.getElementById("resetDefaultBtn");
const saveSettingsBtn = document.getElementById("saveSettingsBtn");
const settingsError = document.getElementById("settingsError");
const helpForm = document.getElementById("helpForm");

function showOutput(data) {
  const outEl = document.getElementById("output") || document.getElementById("rawOutput"); if (!outEl) return;
  if (output) output.textContent = typeof data === "string" ? data : JSON.stringify(data, null, 2);
}

  const div = document.createElement("div");

function pickNiceName(existing) {
  const used = new Set(existing.map((m) => m.toLowerCase()));
  const pool = NICE_NAMES.filter((n) => !used.has(n.toLowerCase()));
  if (pool.length) return pool[Math.floor(Math.random() * pool.length)];
  return "Apex" + Math.floor(100 + Math.random() * 900);
}

function renderSettingsList() {
  if (movesList) movesList.innerHTML = "";
  draftMoves.forEach((move, idx) => {
    const li = document.createElement("li");
    li.className = "list-group-item move-item text-light d-flex align-items-center gap-2";
    li.draggable = true;
    li.addEventListener("dragstart", () => { draggedIndex = idx; li.classList.add("dragging"); });
    li.addEventListener("dragend", () => { draggedIndex = null; li.classList.remove("dragging"); });
li.addEventListener("dragover", (e) => e.preventDefault());
    li.addEventListener("drop", (e) => {
      e.preventDefault();
      if (draggedIndex === null || draggedIndex === idx) return;
      const [moved] = draftMoves.splice(draggedIndex, 1);
      draftMoves.splice(idx, 0, moved);
      renderSettingsList();
    });

    const handle = document.createElement("span");
    handle.className = "text-secondary px-1";
    if (handle) handle.textContent = "::";

    const input = document.createElement("input");
    input.type = "text";
    input.className = "form-control form-control-sm bg-dark text-light border-secondary";
    input.value = move;
    input.addEventListener("input", (e) => { draftMoves[idx] = e.target.value; });

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "btn btn-sm btn-outline-danger";
    if (removeBtn) removeBtn.textContent = "x";
removeBtn.addEventListener("click", () => { draftMoves.splice(idx, 1); renderSettingsList(); });

    li.append(handle, input, removeBtn);
    if (movesList) movesList.appendChild(li);
  });

  const count = draftMoves.length;
  if (settingsError) settingsError.textContent = (count >= 3 && count % 2 === 1) ? "" : "Current count: " + count + ". Must be an odd number >= 3.";
}

openSettingsBtn?.addEventListener("click", () => { draftMoves = [...currentMoves]; renderSettingsList(); });
addMoveBtn?.addEventListener("click", () => { draftMoves.push(pickNiceName(draftMoves)); renderSettingsList(); });
resetDefaultBtn?.addEventListener("click", () => { draftMoves = [...DEFAULT_MOVES]; renderSettingsList(); });

saveSettingsBtn?.addEventListener("click", async () => {
  const cleaned = draftMoves.map((m) => m.trim()).filter(Boolean);
  if (cleaned.length < 3 || cleaned.length % 2 === 0) {
    if (settingsError) settingsError.textContent = "Moves count must be an odd number >= 3 and non-empty.";
    return;
  }
  currentMoves = cleaned;
  const modal = bootstrap.Modal.getInstance(document.getElementById("settingsModal"));
  if (modal) modal.hide();
  await prepareRound();
});

function renderMoveButtons(moves) {
  if (movesButtons) movesButtons.innerHTML = "";
  moves.forEach((move) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn btn-primary move-tile";
    if (btn) btn.textContent = move;
btn.addEventListener("click", () => playMove(move));
    if (movesButtons) movesButtons.appendChild(btn);
  });
}

async function prepareRound() {
  battleBanner?.classList?.add("d-none");
  const res = await fetch("/api/round/prepare", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ moves: currentMoves })
    });
    const data = await res.json();
    if (!res.ok) { showOutput(data); return; }
    const moves = Array.isArray(data.moves) && data.moves.length ? data.moves : currentMoves;
    currentMoves = moves;
    currentRound = Object.assign({}, data, { moves });
    if (roundMeta) roundMeta.textContent = "Round ID: " + data.roundId + " | HMAC: " + data.hmac;
    renderMoveButtons(moves);
    showOutput(data);
}

async function playMove(userMove) {
  if (!currentRound || !currentRound.roundId) await prepareRound();
  const res = await fetch("/api/round/play", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ roundId: currentRound.roundId, userMove })
    });
    const data = await res.json();
    showOutput(data);
    if (res.ok) {
      const tone = data.outcome === "win" ? "alert-success" : data.outcome === "lose" ? "alert-danger" : "alert-warning";
      battleBanner.className = "alert mt-3 mb-0 " + tone;
      if (battleBanner) battleBanner.textContent = "You: " + data.userMove + " | Computer: " + data.computerMove + " | Result: " + String(data.outcome).toUpperCase();
      battleBanner?.classList?.remove("d-none");
      if (resultBox && battleBanner) resultBox.textContent = battleBanner.textContent;
      if (data.payload) verifyPayload.value = data.payload;
      if (data.secret) verifySecret.value = data.secret;
      verifyHmac.value = data.hmac || (currentRound && currentRound.hmac) || "";
    }
}

verifyBtn.addEventListener("click", async () => {
  const res = await fetch("/api/round/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        payload: verifyPayload.value.trim(),
        secret: verifySecret.value.trim(),
        hmac: verifyHmac.value.trim()
      })
    });
    const verifyData = await res.json();
      showOutput(verifyData);
      const verifyEl = document.getElementById("verifyResult");
      if (verifyEl) {
        const ok = verifyData?.valid ?? verifyData?.isValid ?? false;
        verifyEl.className = "small mt-2 alert py-1 px-2 " + (ok ? "alert-success" : "alert-danger");
        verifyEl.textContent = verifyData?.message || (ok ? "HMAC Verified: VALID" : "HMAC Verified: INVALID");
      }
});

prepareBtn?.addEventListener("click", prepareRound);
prepareRound();


document.addEventListener("DOMContentLoaded", () => {
  const modalEl = document.getElementById("settingsModal");
  if (modalEl && typeof draftMoves !== "undefined" && typeof currentMoves !== "undefined" && typeof renderSettingsList === "function") {
    modalEl.addEventListener("show.bs.modal", () => {
      draftMoves = [...currentMoves];
      renderSettingsList();
    });
  }
});
document.addEventListener("shown.bs.modal", (e) => {
  if (e.target.id !== "settingsModal") return;
  const list = document.getElementById("movesList");
  if (!list || list.children.length > 0) return;
  const fallbackMoves = (typeof draftMoves !== "undefined" && draftMoves.length) ? draftMoves : ["Rock", "Paper", "Scissors"];
  list.innerHTML = fallbackMoves.map((m, i) => `<li class="list-group-item bg-dark text-light border-secondary">${i + 1}. ${m}</li>`).join("");
});
// --- modal-controls-fix start ---
(() => {
  const DEFAULT_LIST = ["Rock", "Paper", "Scissors"];
  const EXTRA_NAMES = ["Spock", "Lizard", "Gun", "Fire", "Water", "Air", "Lightning", "Shield", "Blade"];
  let modalMoves = [...DEFAULT_LIST];

  function syncList() {
    const ul = document.getElementById("movesList");
    if (!ul) return;
    ul.innerHTML = "";
    modalMoves.forEach((name, idx) => {
      const li = document.createElement("li");
      li.className = "list-group-item bg-dark text-light border-secondary d-flex justify-content-between align-items-center gap-2";

      const input = document.createElement("input");
      input.className = "form-control form-control-sm bg-dark text-light border-secondary";
      input.value = name;
      input.addEventListener("input", (e) => { modalMoves[idx] = e.target.value; });

      const del = document.createElement("button");
      del.type = "button";
      del.className = "btn btn-sm btn-outline-danger";
      del.textContent = "×";
      del.addEventListener("click", () => {
        if (modalMoves.length <= 3) return;
        modalMoves.splice(idx, 1);
        syncList();
      });

      li.append(input, del);
      ul.appendChild(li);
    });

    const err = document.getElementById("settingsError");
    if (err) {
      const ok = modalMoves.length >= 3 && modalMoves.length % 2 === 1;
      err.textContent = ok ? "" : `Count: ${modalMoves.length}. Must be odd >= 3.`;
    }
  }

  document.addEventListener("shown.bs.modal", (e) => {
    if (e.target.id !== "settingsModal") return;
    const base = (typeof currentMoves !== "undefined" && Array.isArray(currentMoves) && currentMoves.length)
      ? currentMoves
      : DEFAULT_LIST;
    modalMoves = [...base];
    syncList();
  });

  document.addEventListener("click", async (e) => {
    const target = e.target.closest("#addMoveBtn, #resetDefaultBtn, #saveSettingsBtn");
    if (!target) return;

    if (target.id === "addMoveBtn") {
      const used = new Set(modalMoves.map(m => m.trim().toLowerCase()));
      const next = EXTRA_NAMES.find(n => !used.has(n.toLowerCase())) || `Move${modalMoves.length + 1}`;
      modalMoves.push(next);
      syncList();
    }

    if (target.id === "resetDefaultBtn") {
      modalMoves = [...DEFAULT_LIST];
      syncList();
    }

    if (target.id === "saveSettingsBtn") {
      const cleaned = modalMoves.map(m => m.trim()).filter(Boolean);
      if (cleaned.length < 3 || cleaned.length % 2 === 0) {
        const err = document.getElementById("settingsError");
        if (err) err.textContent = "Moves count must be an odd number >= 3.";
        return;
      }
      if (typeof currentMoves !== "undefined") currentMoves = [...cleaned];
      if (typeof draftMoves !== "undefined") draftMoves = [...cleaned];

      const modalEl = document.getElementById("settingsModal");
      const inst = modalEl ? bootstrap.Modal.getInstance(modalEl) : null;
      if (inst) inst.hide();

      if (typeof prepareRound === "function") {
        await prepareRound();
      }
    }
  });
})();
// --- modal-controls-fix end ---