import { LeaveService, calculateWorkingDays, getTodayIsoDate } from "./leaveService.js";

const service = new LeaveService();
const MAX_WORKING_DAYS_PER_REQUEST = 5;

function formatCategoryLabel(category) {
  if (category === "annual") return "Annual Leave";
  if (category === "sick") return "Sick Leave";
  if (category === "casual") return "Casual Leave";
  return category || "";
}

function formatRoleLabel(role) {
  const normalized = String(role || "").toLowerCase();
  if (normalized === "hr") return "Role: HR";
  if (normalized === "manager") return "Role: Manager";
  return "Role: Employee";
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&")
    .replace(/</g, "<")
    .replace(/>/g, ">")
    .replace(/"/g, "\"")
    .replace(/'/g, "\'");
}

function parseLocalDate(isoStr) {
  if (!isoStr || typeof isoStr !== "string") return null;
  const parts = isoStr.split("-");
  if (parts.length !== 3) return null;
  const y = Number(parts[0]);
  const m = Number(parts[1]) - 1;
  const d = Number(parts[2]);
  const dt = new Date(y, m, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m || dt.getDate() !== d) return null;
  return dt;
}

const ONBOARDED_SESSION_KEY = "leave_console_onboarded_v1";

function initWelcomeGate(onCompleteCallback) {
  const gateOverlay = document.getElementById("welcomeGateOverlay");
  const consoleWrapper = document.getElementById("consoleMainWrapper");
  const briefStep = document.getElementById("welcomeBriefStep");
  const selectStep = document.getElementById("welcomeSelectStep");
  const getStartedBtn = document.getElementById("welcomeGetStartedBtn");
  const gateTeamSelect = document.getElementById("gateTeamSelect");
  const gateMemberSelect = document.getElementById("gateMemberSelect");
  const confirmBtn = document.getElementById("confirmGateSelectionBtn");

  if (!gateOverlay || !consoleWrapper) return;

  const alreadyOnboarded = sessionStorage.getItem(ONBOARDED_SESSION_KEY) === "true";
  if (alreadyOnboarded) {
    gateOverlay.hidden = true;
    consoleWrapper.hidden = false;
    return;
  }

  // First visit: show only the welcome gate, hide the console until selection finishes
  gateOverlay.hidden = false;
  consoleWrapper.hidden = true;
  if (briefStep) briefStep.hidden = false;
  if (selectStep) selectStep.hidden = true;

  const teams = service.getTeams();
  const hrUsers = service.getHrUsers();

  function populateGateTeams() {
    if (!gateTeamSelect) return;
    const teamOpts = teams
      .map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.name)}</option>`)
      .join("");
    const hrOpt = hrUsers.length > 0 ? `<option value="hr-dept">HR</option>` : "";
    gateTeamSelect.innerHTML = `${teamOpts}${hrOpt}`;
  }

  function populateGateMembers(teamId) {
    if (!gateMemberSelect) return;
    if (teamId === "hr-dept") {
      const hrUser = hrUsers[0];
      gateMemberSelect.innerHTML = hrUser
        ? `<option value="${escapeHtml(hrUser.id)}" selected>${escapeHtml(hrUser.name)} (HR)</option>`
        : "";
      gateMemberSelect.disabled = true;
      return;
    }

    gateMemberSelect.disabled = false;
    const members = service.getUsersByTeam(teamId);
    gateMemberSelect.innerHTML = members
      .map(
        (m) =>
          `<option value="${escapeHtml(m.id)}">${escapeHtml(m.name)} (${escapeHtml(String(m.role || "employee").toUpperCase())})</option>`
      )
      .join("");
  }

  populateGateTeams();
  if (gateTeamSelect?.value) {
    populateGateMembers(gateTeamSelect.value);
  }

  getStartedBtn?.addEventListener("click", () => {
    if (briefStep) briefStep.hidden = true;
    if (selectStep) selectStep.hidden = false;
    gateTeamSelect?.focus();
  });

  gateTeamSelect?.addEventListener("change", () => {
    populateGateMembers(gateTeamSelect.value);
  });

  confirmBtn?.addEventListener("click", () => {
    const chosenTeamId = gateTeamSelect?.value || teams[0]?.id || "";
    const chosenMemberId = gateMemberSelect?.value || "";

    service.setSelection(chosenTeamId, chosenMemberId);
    sessionStorage.setItem(ONBOARDED_SESSION_KEY, "true");

    // Hide the intro page permanently for this session and reveal your original console
    gateOverlay.hidden = true;
    consoleWrapper.hidden = false;

    if (typeof onCompleteCallback === "function") {
      onCompleteCallback();
    }
  });
  const backToBriefBtn = document.getElementById("backToWelcomeBriefBtn");

  getStartedBtn?.addEventListener("click", () => {
    if (briefStep) briefStep.hidden = true;
    if (selectStep) selectStep.hidden = false;
    gateTeamSelect?.focus();
  });

  backToBriefBtn?.addEventListener("click", () => {
    if (selectStep) selectStep.hidden = true;
    if (briefStep) briefStep.hidden = false;
    getStartedBtn?.focus();
  });
}

/* =========================================================================
   PAGE 1: index.html
   ========================================================================= */
function initHomePage() {
  const teamSelect = document.getElementById("teamSelect");
  const chooseTeamBtn = document.getElementById("chooseTeamBtn");
  const memberSelect = document.getElementById("memberSelect");
  const selectedProfileLabel = document.getElementById("selectedProfileLabel");
  const selectionStatusMessage = document.getElementById("selectionStatusMessage");
  const quoteTextEl = document.getElementById("dailyQuoteText");
  const quoteAuthorEl = document.getElementById("dailyQuoteAuthor");
  const quoteTagEl = document.getElementById("dailyQuoteTag");
  const nextQuoteBtn = document.getElementById("nextQuoteBtn");

  if (!teamSelect && !memberSelect && !quoteTextEl) {
    return;
  }

  const teams = service.getTeams();
  const hrUsers = service.getHrUsers();

  function renderTeamOptions(selectedTeamId) {
    if (!teamSelect) return;
    const teamOptionsHtml = teams
      .map(
        (t) =>
          `<option value="${escapeHtml(t.id)}" ${t.id === selectedTeamId ? "selected" : ""}>${escapeHtml(t.name)}</option>`
      )
      .join("");

    const hrOptionHtml =
      hrUsers.length > 0
        ? `<option value="hr-dept" ${selectedTeamId === "hr-dept" ? "selected" : ""}>HR</option>`
        : "";

    teamSelect.innerHTML = `${teamOptionsHtml}${hrOptionHtml}`;
  }

  function updateSelectionSummary(note = "") {
    const u = service.getActiveUser();
    const t = service.getActiveTeam();
    if (selectedProfileLabel) {
      selectedProfileLabel.textContent = u
        ? `${t?.name || u.teamName || ""} · ${u.name} (${String(u.role || "").toUpperCase()})`
        : "Not selected yet";
    }
    if (selectionStatusMessage && note) {
      selectionStatusMessage.textContent = note;
    }
  }

  function populateMembersForTeam(teamId, preferredUserId, note = "") {
    if (!memberSelect) return;

    if (teamId === "hr-dept") {
      const hrUser = hrUsers[0] || service.getActiveUser();
      memberSelect.innerHTML = hrUser
        ? `<option value="${escapeHtml(hrUser.id)}" selected>${escapeHtml(hrUser.name)} (${escapeHtml(String(hrUser.role || "hr").toUpperCase())})</option>`
        : "";
      memberSelect.disabled = true;
      service.setSelection("hr-dept", hrUser?.id);
      updateSelectionSummary(note);
      return;
    }

    memberSelect.disabled = false;
    const members = service.getUsersByTeam(teamId);
    const chosenId = members.some((m) => m.id === preferredUserId)
      ? preferredUserId
      : members[0]?.id || "";

    memberSelect.innerHTML = members
      .map(
        (m) =>
          `<option value="${escapeHtml(m.id)}" ${m.id === chosenId ? "selected" : ""}>${escapeHtml(m.name)} (${escapeHtml(String(m.role || "employee").toUpperCase())})</option>`
      )
      .join("");

    service.setSelection(teamId, chosenId);
    updateSelectionSummary(note);
  }

  function syncHomeWithActiveService() {
    const activeTeam = service.getActiveTeam();
    const activeUser = service.getActiveUser();
    const initialTeamId =
      String(activeUser?.role || "").toLowerCase() === "hr" && service.state?.selectedTeamId === "hr-dept"
        ? "hr-dept"
        : activeTeam?.id || teams[0]?.id || "";

    renderTeamOptions(initialTeamId);
    populateMembersForTeam(initialTeamId, activeUser?.id);
  }

  syncHomeWithActiveService();

  teamSelect?.addEventListener("change", () => {
    populateMembersForTeam(teamSelect.value, null, "Team updated.");
  });

  chooseTeamBtn?.addEventListener("click", () => {
    if (!teamSelect?.value) return;
    populateMembersForTeam(teamSelect.value, null, "Team selected.");
    memberSelect?.focus();
  });

  memberSelect?.addEventListener("change", () => {
    service.setSelection(teamSelect?.value || service.getActiveTeam()?.id, memberSelect.value);
    updateSelectionSummary("Active member updated.");
  });

  function renderQuote() {
    const q = service.getCurrentQuote();
    if (!q) return;
    if (quoteTextEl) quoteTextEl.textContent = `“${q.text}”`;
    if (quoteAuthorEl) quoteAuthorEl.textContent = q.author ? `— ${q.author}` : "";
    if (quoteTagEl && q.tag) quoteTagEl.textContent = q.tag;
  }

  renderQuote();

  nextQuoteBtn?.addEventListener("click", () => {
    service.cycleNextQuote();
    renderQuote();
  });

  return { syncHomeWithActiveService };
}
/* =========================================================================
   PAGE 2: dashboard.html
   ========================================================================= */
function initDashboardPage() {
  const headerTeamName = document.getElementById("headerTeamName");
  const headerEmployeeName = document.getElementById("headerEmployeeName");
  const headerEmployeeRole = document.getElementById("headerEmployeeRole");
  const leaveHistoryTableBody = document.getElementById("leaveHistoryTableBody");
  const leaveHistoryCount = document.getElementById("leaveHistoryCount");
  const balanceCycleLabel = document.getElementById("balanceCycleLabel");

  const reviewSection = document.getElementById("leaveReviewSection");
  const reviewScopeHint = document.getElementById("reviewScopeHint");
  const reviewQueueCount = document.getElementById("reviewQueueCount");
  const reviewTableBody = document.getElementById("leaveReviewTableBody");
  const reviewTeamHeader = document.getElementById("reviewTeamHeader");

  const reviewDetailBackdrop = document.getElementById("reviewDetailBackdrop");
  const closeReviewDetailBtn = document.getElementById("closeReviewDetailBtn");
  const reviewDetailBody = document.getElementById("reviewDetailBody");
  const reviewDecisionComment = document.getElementById("reviewDecisionComment");
  const reviewCommentError = document.getElementById("reviewCommentError");
  const modalApproveBtn = document.getElementById("modalApproveRequestBtn");
  const modalRejectBtn = document.getElementById("modalRejectRequestBtn");

  if (!headerEmployeeName && !leaveHistoryTableBody && !reviewTableBody) return;

  const user = service.getActiveUser();
  const team = service.getActiveTeam();
  if (!user) return;
  

  let inspectedRequestId = null;

  if (headerTeamName) headerTeamName.textContent = team?.name || user.teamName || "";
  if (headerEmployeeName) headerEmployeeName.textContent = user.name || "";
  if (headerEmployeeRole) headerEmployeeRole.textContent = formatRoleLabel(user.role);
  if (balanceCycleLabel && service.state?.cycleLabel) {
    balanceCycleLabel.textContent = `Cycle: ${service.state.cycleLabel}`;
  }
  

  function renderQuotaAndHistory() {
    const currentUser = service.getActiveUser();
    if (!currentUser) return;
    const quota = service.getUserQuotaSummary(currentUser.id);

    for (const cat of ["annual", "sick", "casual"]) {
      const remEl = document.getElementById(`${cat}RemainingVal`);
      const totEl = document.getElementById(`${cat}TotalVal`);
      const usedEl = document.getElementById(`${cat}UsedVal`);
      const pendEl = document.getElementById(`${cat}PendingVal`);

      if (remEl) remEl.textContent = `${quota[cat].remaining} days`;
      if (totEl) totEl.textContent = String(quota[cat].total);
      if (usedEl) usedEl.textContent = String(quota[cat].used);
      if (pendEl) pendEl.textContent = String(quota[cat].pending);
    }

    const requests = service.getRequestsForUser(currentUser.id);
    if (leaveHistoryCount) {
      leaveHistoryCount.textContent = `${requests.length} ${requests.length === 1 ? "record" : "records"}`;
    }

    if (leaveHistoryTableBody) {
      if (requests.length === 0) {
        leaveHistoryTableBody.innerHTML = `
          <tr>
            <td colspan="8" class="text-center py-4 small" style="color: var(--text-secondary);">
              No leave records found.
            </td>
          </tr>
        `;
      } else {
        leaveHistoryTableBody.innerHTML = requests
          .map((req) => {
            const st = String(req.status || "pending").toLowerCase();
            const statusClass =
              st === "approved"
                ? "status-approved"
                : st === "rejected"
                ? "status-rejected"
                : "status-pending";
            const catType = req.type || req.category;
            const daysVal = req.days ?? req.workingDays;
            const commentText = req.reviewerComment ?? req.decisionComment ?? "—";

            return `
              <tr>
                <td class="fw-semibold">${escapeHtml(req.memberName)}</td>
                <td>${escapeHtml(formatCategoryLabel(catType))}</td>
                <td>${escapeHtml(req.startDate)}</td>
                <td>${escapeHtml(req.endDate)}</td>
                <td><strong>${escapeHtml(daysVal)}</strong>d</td>
                <td>${escapeHtml(req.reason)}</td>
                <td><span class="status-pill ${statusClass}">${escapeHtml(st)}</span></td>
                <td class="small" style="color: var(--text-secondary);">${escapeHtml(commentText)}</td>
              </tr>
            `;
          })
          .join("");
      }
    }
  }

  function closeReviewModal() {
    if (!reviewDetailBackdrop) return;
    reviewDetailBackdrop.hidden = true;
    document.body.classList.remove("modal-open-blur");
    inspectedRequestId = null;
    if (reviewCommentError) reviewCommentError.textContent = "";
    reviewDecisionComment?.classList.remove("is-invalid");
  }

  function openReviewModal(requestId) {
    const req = service.getRequestById(requestId);
    if (!req || !reviewDetailBackdrop || !reviewDetailBody) return;

    inspectedRequestId = req.id;
    const catType = req.type || req.category;
    const daysVal = req.days ?? req.workingDays;
    const st = String(req.status || "pending").toLowerCase();
    const fullDescription = req.description || req.reason || "No description provided.";
    const existingComment = req.decisionComment || req.reviewerComment || "";

    reviewDetailBody.innerHTML = `
      <div class="row g-2 mb-2">
        <div class="col-6"><strong>Applicant:</strong> ${escapeHtml(req.memberName)}</div>
        <div class="col-6"><strong>Team:</strong> ${escapeHtml(req.teamName || "—")}</div>
        <div class="col-6"><strong>Type:</strong> ${escapeHtml(formatCategoryLabel(catType))}</div>
        <div class="col-6"><strong>Days:</strong> ${escapeHtml(daysVal)}d (${escapeHtml(st)})</div>
        <div class="col-12"><strong>Dates:</strong> ${escapeHtml(req.startDate)} → ${escapeHtml(req.endDate)}</div>
        <div class="col-12"><strong>Reason:</strong> ${escapeHtml(req.reason)}</div>
      </div>
      <div class="p-3 rounded-3 mt-2" style="background: var(--bg-input); border: 1px solid var(--border-subtle);">
        <div class="fw-semibold mb-1" style="color: var(--accent-warm);">Description</div>
        <div>${escapeHtml(fullDescription)}</div>
      </div>
    `;

    if (reviewDecisionComment) {
      reviewDecisionComment.value = existingComment === "Awaiting review" ? "" : existingComment;
      reviewDecisionComment.classList.remove("is-invalid");
    }
    if (reviewCommentError) {
      reviewCommentError.textContent = "";
    }

    reviewDetailBackdrop.hidden = false;
    document.body.classList.add("modal-open-blur");
    closeReviewDetailBtn?.focus();
  }

  function renderReviewQueue() {
    const currentUser = service.getActiveUser();
    if (!currentUser || !reviewSection || !reviewTableBody) return;

    const role = String(currentUser.role || "employee").toLowerCase();
    const canReview = role === "manager" || role === "hr";
    reviewSection.hidden = !canReview;
    if (!canReview) return;

    const isManager = role === "manager";
    if (reviewTeamHeader) {
      reviewTeamHeader.hidden = isManager;
    }

    if (reviewScopeHint) {
      reviewScopeHint.textContent =
        role === "hr"
          ? "HR View: Review and update leave requests of managers only. Click a request row to inspect."
          : `Manager View (${currentUser.teamName || "Team"}): Review and update team employee requests. Click a row to inspect.`;
    }

    const reviewList = service.getReviewableRequests(currentUser.id);
    const colSpan = isManager ? 7 : 8;

    if (reviewQueueCount) {
      reviewQueueCount.textContent = `${reviewList.length} ${reviewList.length === 1 ? "request" : "requests"}`;
    }

    if (reviewList.length === 0) {
      reviewTableBody.innerHTML = `
        <tr>
          <td colspan="${colSpan}" class="text-center py-4 small" style="color: var(--text-secondary);">
            No leave requests in your review queue.
          </td>
        </tr>
      `;
      return;
    }

    reviewTableBody.innerHTML = reviewList
      .map((req) => {
        const st = String(req.status || "pending").toLowerCase();
        const statusClass =
          st === "approved"
            ? "status-approved"
            : st === "rejected"
            ? "status-rejected"
            : "status-pending";
        const catType = req.type || req.category;
        const daysVal = req.days ?? req.workingDays;
        const teamCell = isManager
          ? ""
          : `<td class="review-team-col">${escapeHtml(req.teamName || "")}</td>`;

        return `
          <tr class="review-request-row" data-req-id="${escapeHtml(req.id)}" style="cursor: pointer;">
            <td class="fw-semibold">${escapeHtml(req.memberName)}</td>
            ${teamCell}
            <td>${escapeHtml(formatCategoryLabel(catType))}</td>
            <td>${escapeHtml(req.startDate)} → ${escapeHtml(req.endDate)}</td>
            <td><strong>${escapeHtml(daysVal)}</strong>d</td>
            <td>${escapeHtml(req.reason)}</td>
            <td><span class="status-pill ${statusClass}">${escapeHtml(st)}</span></td>
            <td>
              <div class="d-flex flex-wrap gap-1">
                <button
                  type="button"
                  class="btn btn-sm btn-success review-action-btn"
                  data-req-id="${escapeHtml(req.id)}"
                  data-decision="approved"
                  ${st === "approved" ? "disabled" : ""}
                >
                  Accept
                </button>
                <button
                  type="button"
                  class="btn btn-sm btn-outline-danger review-action-btn"
                  data-req-id="${escapeHtml(req.id)}"
                  data-decision="rejected"
                  ${st === "rejected" ? "disabled" : ""}
                >
                  Reject
                </button>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");

    reviewTableBody.querySelectorAll(".review-request-row").forEach((row) => {
      row.addEventListener("click", (e) => {
        if (e.target.closest(".review-action-btn")) return;
        const reqId = row.getAttribute("data-req-id");
        if (reqId) openReviewModal(reqId);
      });
    });

    reviewTableBody.querySelectorAll(".review-action-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const reqId = btn.getAttribute("data-req-id");
        const decision = btn.getAttribute("data-decision");
        if (decision === "rejected") {
          openReviewModal(reqId);
          reviewDecisionComment?.focus();
          return;
        }
        const outcome = service.reviewLeaveRequest(reqId, decision, "");
        if (outcome.ok) {
          renderQuotaAndHistory();
          renderReviewQueue();
        }
      });
    });
  }

  closeReviewDetailBtn?.addEventListener("click", closeReviewModal);
  reviewDetailBackdrop?.addEventListener("click", (e) => {
    if (e.target === reviewDetailBackdrop) closeReviewModal();
  });

  modalApproveBtn?.addEventListener("click", () => {
    if (!inspectedRequestId) return;
    const commentVal = reviewDecisionComment?.value || "";
    const outcome = service.reviewLeaveRequest(inspectedRequestId, "approved", commentVal);
    if (outcome.ok) {
      closeReviewModal();
      renderQuotaAndHistory();
      renderReviewQueue();
    }
  });

  modalRejectBtn?.addEventListener("click", () => {
    if (!inspectedRequestId) return;
    const commentVal = (reviewDecisionComment?.value || "").trim();
    if (!commentVal) {
      reviewDecisionComment?.classList.add("is-invalid");
      if (reviewCommentError) {
        reviewCommentError.textContent = "Please enter a comment before rejecting a request.";
      }
      reviewDecisionComment?.focus();
      return;
    }

    const outcome = service.reviewLeaveRequest(inspectedRequestId, "rejected", commentVal);
    if (outcome.ok) {
      closeReviewModal();
      renderQuotaAndHistory();
      renderReviewQueue();
    }
  });

  reviewDecisionComment?.addEventListener("input", () => {
    if ((reviewDecisionComment.value || "").trim().length > 0) {
      reviewDecisionComment.classList.remove("is-invalid");
      if (reviewCommentError) reviewCommentError.textContent = "";
    }
  });

  renderQuotaAndHistory();
  renderReviewQueue();

  const openBtn = document.getElementById("openRequestLeaveBtn");
  const closeBtn = document.getElementById("closeRequestLeaveBtn");
  const cancelBtn = document.getElementById("cancelRequestLeaveBtn");
  const submitBtn = document.getElementById("submitLeaveRequestBtn");
  const backdrop = document.getElementById("leaveRequestBackdrop");
  const form = document.getElementById("leaveRequestForm");
  const typeSelect = document.getElementById("leaveTypeSelect");
  const startInput = document.getElementById("leaveStartDate");
  const endInput = document.getElementById("leaveEndDate");
  const reasonInput = document.getElementById("leaveReasonInput");
  const descTextarea = document.getElementById("leaveDescriptionTextarea");
  const descCount = document.getElementById("descriptionCharCount");
  const workingDaysEl = document.getElementById("calculatedWorkingDays");
  const balancePreviewEl = document.getElementById("balancePreviewText");
  const validationBanner = document.getElementById("formValidationBanner");

  const typeFeedback = document.getElementById("leaveTypeFeedback");
  const startFeedback = document.getElementById("startDateFeedback");
  const endFeedback = document.getElementById("endDateFeedback");
  const reasonFeedback = document.getElementById("reasonFeedback");
  const descFeedback = document.getElementById("descriptionFeedback");

  const touchedFields = new Set();

  const isHrUser = String(user.role || "").toLowerCase() === "hr";
  if (openBtn) {
    openBtn.hidden = isHrUser;
    openBtn.disabled = isHrUser;
}
function openModal() {
  if (!backdrop || String(service.getActiveUser()?.role || "").toLowerCase() === "hr") {
    return;
  }
  resetFormValidationState();
  backdrop.hidden = false;
  document.body.classList.add("modal-open-blur");
  openBtn?.setAttribute("aria-expanded", "true");
  (typeSelect || closeBtn)?.focus();
}

  function hasOverlapWithUserLeaves(userId, startIso, endIso) {
    const startObj = parseLocalDate(startIso);
    const endObj = parseLocalDate(endIso);
    if (!startObj || !endObj || endObj < startObj) return false;

    const existing = service.getRequestsForUser(userId).filter((r) => r.status !== "rejected");
    return existing.some((req) => {
      const reqStart = parseLocalDate(req.startDate);
      const reqEnd = parseLocalDate(req.endDate);
      if (!reqStart || !reqEnd) return false;
      return startObj <= reqEnd && endObj >= reqStart;
    });
  }

  function setFieldState(inputEl, feedbackEl, isValid, message, showError) {
    if (!inputEl) return;
    inputEl.classList.remove("is-valid", "is-invalid");
    if (showError && !isValid) {
      inputEl.classList.add("is-invalid");
    } else if (touchedFields.has(inputEl.id) && isValid) {
      inputEl.classList.add("is-valid");
    }
    if (feedbackEl) {
      feedbackEl.textContent = !isValid && showError ? message : "";
    }
  }

  function validateFormLive(forceShowAll = false) {
    const currentUser = service.getActiveUser();
    const todayIso = getTodayIsoDate();
    if (startInput) {
      startInput.min = todayIso;
    }

    const category = typeSelect?.value || "";
    const startVal = startInput?.value || "";
    const endVal = endInput?.value || "";
    const reasonVal = (reasonInput?.value || "").trim();
    const descVal = (descTextarea?.value || "").trim();

    if (descCount && descTextarea) {
      descCount.textContent = `${descTextarea.value.length} characters`;
    }

    const startObj = parseLocalDate(startVal);
    const endObj = parseLocalDate(endVal);
    const workingDays =
      startObj && endObj && endObj >= startObj ? calculateWorkingDays(startVal, endVal) : 0;

    if (workingDaysEl) {
      workingDaysEl.textContent = `${workingDays} ${workingDays === 1 ? "day" : "days"}`;
    }

    const quotaByCat = currentUser ? service.getUserQuotaSummary(currentUser.id) : null;
    const selectedQuota = category && quotaByCat ? quotaByCat[category] : null;

    if (balancePreviewEl) {
      if (!selectedQuota) {
        balancePreviewEl.textContent = "Select a leave category to preview remaining balance.";
      } else {
        balancePreviewEl.textContent =
          `${formatCategoryLabel(category)}: ${selectedQuota.remaining} day(s) remaining ` +
          `(Total ${selectedQuota.total}, Used ${selectedQuota.used}, Pending ${selectedQuota.pending}).`;
      }
    }

    const categoryValid = ["annual", "sick", "casual"].includes(category);
    const showCatErr = forceShowAll || touchedFields.has("leaveTypeSelect");
    setFieldState(typeSelect, typeFeedback, categoryValid, "Please select a leave category.", showCatErr);

    const isPastStart = Boolean(startObj && startVal < todayIso);
    const startValid = Boolean(startObj) && !isPastStart;
    const startErrorMsg = !startObj
      ? "Please enter a valid start date."
      : `Start date cannot be in the past (${todayIso} or later).`;
    const showStartErr = forceShowAll || touchedFields.has("leaveStartDate");
    setFieldState(startInput, startFeedback, startValid, startErrorMsg, showStartErr);

    let endValid = Boolean(endObj);
    let endErrorMsg = "Please enter a valid end date.";
    if (startObj && endObj && endObj < startObj) {
      endValid = false;
      endErrorMsg = "End date must be on or after start date.";
    }
    const showEndErr = forceShowAll || touchedFields.has("leaveEndDate");
    setFieldState(endInput, endFeedback, endValid, endErrorMsg, showEndErr);

    let dateRangeRuleValid = true;
    let dateRangeRuleMsg = "";

    if (startValid && endValid) {
      if (workingDays <= 0) {
        dateRangeRuleValid = false;
        dateRangeRuleMsg = "Selected dates include 0 Monday–Friday working days.";
      } else if (workingDays > MAX_WORKING_DAYS_PER_REQUEST) {
        dateRangeRuleValid = false;
        dateRangeRuleMsg = `Maximum ${MAX_WORKING_DAYS_PER_REQUEST} working days of leave are allowed per request (selected: ${workingDays}).`;
      } else if (currentUser && hasOverlapWithUserLeaves(currentUser.id, startVal, endVal)) {
        dateRangeRuleValid = false;
        dateRangeRuleMsg = "Dates overlap with an existing pending or approved leave request.";
      } else if (selectedQuota && workingDays > selectedQuota.remaining) {
        dateRangeRuleValid = false;
        dateRangeRuleMsg =
          `Requested ${workingDays} working day(s), which exceeds remaining ${formatCategoryLabel(category)} balance (${selectedQuota.remaining} day(s)).`;
      }
    }

    const reasonValid = reasonVal.length > 0;
    const showReasonErr = forceShowAll || touchedFields.has("leaveReasonInput");
    setFieldState(reasonInput, reasonFeedback, reasonValid, "Leave reason is required.", showReasonErr);

    const descValid = descVal.length > 0;
    const showDescErr = forceShowAll || touchedFields.has("leaveDescriptionTextarea");
    setFieldState(descTextarea, descFeedback, descValid, "Detailed description is required.", showDescErr);

    const allValid =
      categoryValid && startValid && endValid && dateRangeRuleValid && reasonValid && descValid;

    if (validationBanner) {
      const shouldShowBanner =
        !dateRangeRuleValid &&
        (forceShowAll ||
          touchedFields.has("leaveStartDate") ||
          touchedFields.has("leaveEndDate") ||
          touchedFields.has("leaveTypeSelect"));

      if (shouldShowBanner && dateRangeRuleMsg) {
        validationBanner.hidden = false;
        validationBanner.textContent = dateRangeRuleMsg;
      } else {
        validationBanner.hidden = true;
        validationBanner.textContent = "";
      }
    }

    if (submitBtn) {
      submitBtn.disabled = !allValid;
    }

    return allValid;
  }

  function resetFormValidationState() {
    touchedFields.clear();
    form?.reset();
    if (startInput) {
      startInput.min = getTodayIsoDate();
    }
    [typeSelect, startInput, endInput, reasonInput, descTextarea].forEach((el) => {
      el?.classList.remove("is-valid", "is-invalid");
    });
    [typeFeedback, startFeedback, endFeedback, reasonFeedback, descFeedback].forEach((fb) => {
      if (fb) fb.textContent = "";
    });
    if (descCount) descCount.textContent = "0 characters";
    validateFormLive(false);
  }

  function openModal() {
    if (!backdrop) return;
    resetFormValidationState();
    backdrop.hidden = false;
    document.body.classList.add("modal-open-blur");
    openBtn?.setAttribute("aria-expanded", "true");
    (typeSelect || closeBtn)?.focus();
  }

  function closeModal() {
    if (!backdrop) return;
    backdrop.hidden = true;
    document.body.classList.remove("modal-open-blur");
    openBtn?.setAttribute("aria-expanded", "false");
    openBtn?.focus();
  }

  openBtn?.addEventListener("click", openModal);
  closeBtn?.addEventListener("click", closeModal);
  cancelBtn?.addEventListener("click", closeModal);

  backdrop?.addEventListener("click", (e) => {
    if (e.target === backdrop) closeModal();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (reviewDetailBackdrop && !reviewDetailBackdrop.hidden) closeReviewModal();
      else if (backdrop && !backdrop.hidden) closeModal();
    }
  });

  const trackedInputs = [typeSelect, startInput, endInput, reasonInput, descTextarea].filter(Boolean);
  trackedInputs.forEach((el) => {
    el.addEventListener("input", () => {
      touchedFields.add(el.id);
      validateFormLive(false);
    });
    el.addEventListener("change", () => {
      touchedFields.add(el.id);
      validateFormLive(false);
    });
    el.addEventListener("blur", () => {
      touchedFields.add(el.id);
      validateFormLive(false);
    });
  });

  form?.addEventListener("submit", (e) => {
    e.preventDefault();
    const isReady = validateFormLive(true);
    if (!isReady) return;

    const result = service.submitLeaveRequest({
      category: typeSelect?.value || "",
      startDate: startInput?.value || "",
      endDate: endInput?.value || "",
      reason: reasonInput?.value || "",
      description: descTextarea?.value || ""
    });

    if (!result.ok) {
      if (validationBanner) {
        validationBanner.hidden = false;
        validationBanner.textContent = result.error;
      }
      return;
    }

    renderQuotaAndHistory();
    renderReviewQueue();
    resetFormValidationState();
    closeModal();
  });

  validateFormLive(false);
}

/* =========================================================================
   PAGE 3: calendar.html
   ========================================================================= */
function initCalendarPage() {
  const compactGrid = document.getElementById("compactCalendarGrid");
  const expandedGrid = document.getElementById("expandedCalendarGrid");
  const pieSvg = document.getElementById("leavePieSvg");

  if (!compactGrid && !expandedGrid && !pieSvg) return;

  const now = new Date();
  const year = now.getFullYear();
  const monthIndex = now.getMonth();
  const monthNames = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];

  const monthLabelEl = document.getElementById("currentMonthLabel");
  const expandedHeadingEl = document.getElementById("expandedCalendarModalTitle");
  const backdrop = document.getElementById("expandedCalendarBackdrop");
  const openInlineBtn = document.getElementById("openExpandedCalendarInlineBtn");
  const compactTrigger = document.getElementById("compactCalendarTrigger");
  const closeModalBtn = document.getElementById("closeExpandedCalendarBtn");
  const resetDemoBtn = document.getElementById("resetDemoBtn");

  const hrSection = document.getElementById("hrCalendarEventSection");
  const hrForm = document.getElementById("hrAddCalendarItemForm");
  const hrTypeInput = document.getElementById("hrCalItemType");
  const hrDateInput = document.getElementById("hrCalItemDate");
  const hrTitleInput = document.getElementById("hrCalItemTitle");
  const hrFeedbackMsg = document.getElementById("hrCalFeedbackMsg");

  const tabsContainer = document.getElementById("threeMonthTabs");
  const pieCenterValue = document.getElementById("pieCenterValue");
  const pieCenterLabel = document.getElementById("pieCenterLabel");
  const pieSelectedSliceInfo = document.getElementById("pieSelectedSliceInfo");
  const pieActiveMonthTitle = document.getElementById("pieActiveMonthTitle");
  const pieColleagueCount = document.getElementById("pieColleagueCount");
  const pieLegend = document.getElementById("pieColleagueLegend");

  const slicePalette = ["#d9a773", "#7fb39e", "#b39ddb", "#82b1c9", "#cf8a63"];

  const activeUser = service.getActiveUser();
  const isHr = String(activeUser?.role || "").toLowerCase() === "hr";
  if (hrSection) {
    hrSection.hidden = !isHr;
  }

  let activeMonthIdx = 1;
  let selectedColleagueIdx = null;
  let currentThreeMonthData = [];

  function rebuildCalendars() {
    if (monthLabelEl) monthLabelEl.textContent = `${monthNames[monthIndex]} ${year}`;
    if (expandedHeadingEl) {
      expandedHeadingEl.textContent = `${monthNames[monthIndex]} ${year} — Leave Reasons & Schedule`;
    }

    const { holidaysMap, celebrationsMap, eventsMap, leavesMap } =
      service.getCalendarEventsForMonth(year, monthIndex);
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
    const firstDayMondayOffset = (new Date(year, monthIndex, 1).getDay() + 6) % 7;

    function fillGrid(targetGrid, showReasons) {
      if (!targetGrid) return;
      targetGrid.innerHTML = "";

      for (let i = 0; i < firstDayMondayOffset; i += 1) {
        const emptyCell = document.createElement("div");
        emptyCell.className = "cal-day-cell cal-day-empty";
        emptyCell.setAttribute("aria-hidden", "true");
        targetGrid.appendChild(emptyCell);
      }

      for (let day = 1; day <= daysInMonth; day += 1) {
        const iso = `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
        const holidayTitle = holidaysMap[iso];
        const celebrationTitle = celebrationsMap[iso];
        const dayEvents = eventsMap[iso] || [];
        const dayLeaves = leavesMap[iso] || [];

        const cell = document.createElement("div");
        cell.className = "cal-day-cell";
        if (holidayTitle) cell.classList.add("cal-day-holiday");
        else if (celebrationTitle) cell.classList.add("cal-day-celebration");
        else if (dayEvents.length > 0 || dayLeaves.length > 0) cell.classList.add("cal-day-has-leave");

        const topRow = document.createElement("div");
        topRow.className = "cal-day-top";

        const numSpan = document.createElement("span");
        numSpan.className = "cal-day-number";
        numSpan.textContent = String(day);
        topRow.appendChild(numSpan);

        if (holidayTitle) {
          const tag = document.createElement("span");
          tag.className = "cal-mini-tag cal-tag-holiday";
          tag.textContent = "Closed";
          topRow.appendChild(tag);
        } else if (celebrationTitle || dayEvents.length > 0) {
          const tag = document.createElement("span");
          tag.className = "cal-mini-tag cal-tag-celebration";
          tag.textContent = "Event";
          topRow.appendChild(tag);
        }

        cell.appendChild(topRow);

        if (showReasons) {
          const reasonBox = document.createElement("div");
          reasonBox.className = "cal-expanded-reasons";

          if (holidayTitle) {
            const hEl = document.createElement("div");
            hEl.className = "cal-note-holiday";
            hEl.textContent = holidayTitle;
            reasonBox.appendChild(hEl);
          }

          if (celebrationTitle) {
            const cEl = document.createElement("div");
            cEl.className = "cal-note-celebration";
            cEl.textContent = celebrationTitle;
            reasonBox.appendChild(cEl);
          }

          for (const evTitle of dayEvents) {
            const evEl = document.createElement("div");
            evEl.className = "cal-note-event";
            evEl.textContent = evTitle;
            reasonBox.appendChild(evEl);
          }

          for (const item of dayLeaves) {
            const rEl = document.createElement("div");
            rEl.className = "cal-reason-chip";
            const teamTag = isHr && item.teamName ? ` [${item.teamName}]` : "";
            rEl.textContent = `${item.member}${teamTag}: ${item.reason}`;
            reasonBox.appendChild(rEl);
          }

          cell.appendChild(reasonBox);
        } else {
          const subEl = document.createElement("div");
          subEl.className = "cal-compact-sub";
          if (holidayTitle) subEl.textContent = "Office Closed";
          else if (celebrationTitle) subEl.textContent = "Celebration";
          else if (dayEvents.length > 0) subEl.textContent = dayEvents[0];
          else if (dayLeaves.length > 0) {
            subEl.textContent =
              isHr && dayLeaves[0].teamName
                ? `${dayLeaves.length} on leave · ${dayLeaves[0].teamName}`
                : `${dayLeaves.length} on leave`;
          }
          cell.appendChild(subEl);
        }

        targetGrid.appendChild(cell);
      }
    }

    fillGrid(compactGrid, false);
    fillGrid(expandedGrid, true);
  }

  function polarToCartesian(cx, cy, r, angleInDegrees) {
    const rad = ((angleInDegrees - 90) * Math.PI) / 180;
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
  }

  function describeArc(cx, cy, r, startAngle, endAngle) {
    const start = polarToCartesian(cx, cy, r, endAngle);
    const end = polarToCartesian(cx, cy, r, startAngle);
    const largeArcFlag = endAngle - startAngle <= 180 ? "0" : "1";
    return [
      "M", cx, cy,
      "L", start.x.toFixed(2), start.y.toFixed(2),
      "A", r, r, 0, largeArcFlag, 0, end.x.toFixed(2), end.y.toFixed(2),
      "Z"
    ].join(" ");
  }

  function applyHighlight(monthData, idx, isClick) {
    if (!monthData || !monthData.colleagues[idx]) return;
    selectedColleagueIdx = idx;
    const totalDays = monthData.colleagues.reduce((acc, c) => acc + c.days, 0);
    const person = monthData.colleagues[idx];
    const pct = totalDays > 0 ? Math.round((person.days / totalDays) * 100) : 0;

    pieSvg?.querySelectorAll(".pie-slice-path").forEach((el, i) => {
      el.classList.toggle("is-selected", i === idx);
    });

    pieLegend?.querySelectorAll(".pie-legend-item").forEach((el, i) => {
      const matched = i === idx;
      el.classList.toggle("is-selected", matched);
      el.querySelector(".pie-member-name")?.classList.toggle("is-highlighted-member", matched);
    });

    if (pieSelectedSliceInfo) {
      const prefix = isClick ? "Selected: " : "";
      const teamSuffix = isHr && person.teamName ? ` · ${person.teamName}` : "";
      pieSelectedSliceInfo.innerHTML =
        `${prefix}<strong class="highlighted-member-inline">${escapeHtml(person.name)}</strong>${escapeHtml(teamSuffix)} ` +
        `(${escapeHtml(person.startDate)} – ${escapeHtml(person.endDate)}) · ${person.days}d (${pct}%) · ${escapeHtml(person.reason)}`;
    }
  }

  function renderTabs() {
    if (!tabsContainer) return;
    tabsContainer.innerHTML = currentThreeMonthData
      .map(
        (m, idx) => `
          <button
            type="button"
            class="month-tab-btn ${idx === activeMonthIdx ? "is-active" : ""}"
            data-month-idx="${idx}"
            aria-pressed="${idx === activeMonthIdx}"
          >
            ${escapeHtml(m.isCurrent ? `${m.shortLabel} (Current)` : m.shortLabel)}
          </button>
        `
      )
      .join("");

    tabsContainer.querySelectorAll(".month-tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeMonthIdx = Number(btn.getAttribute("data-month-idx"));
        selectedColleagueIdx = null;
        renderTabs();
        renderPie(currentThreeMonthData[activeMonthIdx]);
      });
    });
  }

  function renderPie(monthData) {
    if (!pieSvg || !monthData) return;
    const totalDays = monthData.colleagues.reduce((acc, c) => acc + c.days, 0);

    if (pieActiveMonthTitle) {
      pieActiveMonthTitle.textContent = `${monthData.label} Approved Leave Breakdown`;
    }
    if (pieColleagueCount) {
      pieColleagueCount.textContent = `${monthData.colleagues.length} ${monthData.colleagues.length === 1 ? "Colleague" : "Colleagues"}`;
    }
    if (pieCenterValue) pieCenterValue.textContent = String(totalDays);
    if (pieCenterLabel) pieCenterLabel.textContent = "Approved Days";
    if (pieSelectedSliceInfo) {
      pieSelectedSliceInfo.textContent =
        monthData.colleagues.length > 0
          ? `Approved leaves in ${monthData.label} — click a pie slice or colleague to highlight.`
          : `No approved leave records in ${monthData.label}.`;
    }

    pieSvg.innerHTML = "";
    if (pieLegend) pieLegend.innerHTML = "";

    const cx = 140;
    const cy = 140;
    const radius = 116;
    let currentAngle = 0;

    monthData.colleagues.forEach((person, idx) => {
      const color = slicePalette[idx % slicePalette.length];
      const sliceAngle = totalDays > 0 ? (person.days / totalDays) * 360 : 0;
      const nextAngle = currentAngle + sliceAngle;
      const pct = totalDays > 0 ? Math.round((person.days / totalDays) * 100) : 0;

      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", describeArc(cx, cy, radius, currentAngle, nextAngle));
      path.setAttribute("fill", color);
      path.setAttribute("stroke", "#14171a");
      path.setAttribute("stroke-width", "2.5");
      path.classList.add("pie-slice-path");

      path.addEventListener("mouseenter", () => {
        if (selectedColleagueIdx === null) applyHighlight(monthData, idx, false);
      });
      path.addEventListener("click", () => applyHighlight(monthData, idx, true));
      pieSvg.appendChild(path);

      if (pieLegend) {
        const teamLine =
          isHr && person.teamName
            ? `<div class="pie-date-range">${escapeHtml(person.teamName)}</div>`
            : "";
        const li = document.createElement("li");
        li.className = "pie-legend-item";
        li.innerHTML = `
          <div class="d-flex align-items-center gap-2">
            <span class="pie-color-dot" style="background-color: ${color};"></span>
            <div>
              <div class="fw-semibold small pie-member-name">${escapeHtml(person.name)}</div>
              ${teamLine}
              <div class="pie-date-range">${escapeHtml(person.startDate)} → ${escapeHtml(person.endDate)}</div>
              <div class="text-secondary" style="font-size: 0.76rem;">${escapeHtml(person.reason)}</div>
            </div>
          </div>
          <span class="pie-days-pill">${person.days}d · ${pct}%</span>
        `;
        li.addEventListener("click", () => applyHighlight(monthData, idx, true));
        pieLegend.appendChild(li);
      }

      currentAngle = nextAngle;
    });

    const hole = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    hole.setAttribute("cx", String(cx));
    hole.setAttribute("cy", String(cy));
    hole.setAttribute("r", "56");
    hole.setAttribute("fill", "#1c2126");
    pieSvg.appendChild(hole);
  }

  function refreshAllCalendarViews() {
    rebuildCalendars();
    currentThreeMonthData = service.getThreeMonthLeaveDistribution(year, monthIndex);
    renderTabs();
    renderPie(currentThreeMonthData[activeMonthIdx]);
  }

  refreshAllCalendarViews();

  hrForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    if (hrFeedbackMsg) {
      hrFeedbackMsg.hidden = true;
      hrFeedbackMsg.textContent = "";
    }

    const res = service.addCentralCalendarItem({
      type: hrTypeInput?.value || "holiday",
      date: hrDateInput?.value || "",
      title: hrTitleInput?.value || ""
    });

    if (!res.ok) {
      if (hrFeedbackMsg) {
        hrFeedbackMsg.style.color = "#f3c4a8";
        hrFeedbackMsg.hidden = false;
        hrFeedbackMsg.textContent = res.error;
      }
      return;
    }

    hrForm.reset();
    refreshAllCalendarViews();

    if (hrFeedbackMsg) {
      hrFeedbackMsg.style.color = "#7fb39e";
      hrFeedbackMsg.hidden = false;
      hrFeedbackMsg.textContent = "Added to calendar and saved.";
    }
  });

  function openExpanded() {
    if (!backdrop) return;
    backdrop.hidden = false;
    document.body.classList.add("calendar-modal-open");
    closeModalBtn?.focus();
  }

  function closeExpanded() {
    if (!backdrop) return;
    backdrop.hidden = true;
    document.body.classList.remove("calendar-modal-open");
  }

  openInlineBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    openExpanded();
  });
  compactTrigger?.addEventListener("click", openExpanded);
  compactTrigger?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openExpanded();
    }
  });
  closeModalBtn?.addEventListener("click", closeExpanded);
  backdrop?.addEventListener("click", (e) => {
    if (e.target === backdrop) closeExpanded();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && backdrop && !backdrop.hidden) closeExpanded();
  });

  resetDemoBtn?.addEventListener("click", async () => {
    sessionStorage.removeItem(ONBOARDED_SESSION_KEY);
    await service.resetDemo();
    window.location.href = "index.html";
  });
}

document.addEventListener("DOMContentLoaded", async () => {
  await service.init();
  const homeApi = initHomePage();
  initWelcomeGate(() => {
    homeApi?.syncHomeWithActiveService();
  });
  initDashboardPage();
  initCalendarPage();
});