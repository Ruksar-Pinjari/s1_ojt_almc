const STORAGE_KEY = "leave_console_state_v2";
const SEED_URL = "sample-data.json";
const MAX_WORKING_DAYS_PER_REQUEST = 5;

const DEFAULT_ALLOWANCES = {
  annual: 12,
  sick: 6,
  casual: 6
};

function parseIsoDateLocal(isoStr) {
  if (!isoStr || typeof isoStr !== "string") return null;
  const parts = isoStr.split("-");
  if (parts.length !== 3) return null;
  const y = Number(parts[0]);
  const m = Number(parts[1]) - 1;
  const d = Number(parts[2]);
  const dt = new Date(y, m, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m || dt.getDate() !== d) {
    return null;
  }
  return dt;
}

export function formatIsoDate(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getTodayIsoDate() {
  return formatIsoDate(new Date());
}

export function calculateWorkingDays(startIso, endIso) {
  const start = parseIsoDateLocal(startIso);
  const end = parseIsoDateLocal(endIso);
  if (!start || !end || end < start) return 0;

  let count = 0;
  const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  while (cursor <= end) {
    const dayOfWeek = cursor.getDay();
    if (dayOfWeek !== 0 && dayOfWeek !== 6) {
      count += 1;
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return count;
}

function datesOverlap(startA, endA, startB, endB) {
  return startA <= endB && endA >= startB;
}

export class LeaveService {
  constructor() {
    this.state = null;
  }

  async fetchSeed() {
    const res = await fetch(SEED_URL, { cache: "no-store" });
    if (!res.ok) {
      throw new Error(`Failed to load ${SEED_URL} (${res.status})`);
    }
    return res.json();
  }

  normalizeSeed(seed) {
    const teams = Array.isArray(seed.teams) ? seed.teams : [];
    const teamMap = new Map(teams.map((t) => [t.id, t.name]));

    const users = (Array.isArray(seed.users) ? seed.users : []).map((u) => {
      const roleLower = String(u.role || "employee").toLowerCase();
      const teamName =
        u.teamName ||
        (u.teamId ? teamMap.get(u.teamId) || "Team" : roleLower === "hr" ? "HR & People" : "General");
      const allowances = {
        ...DEFAULT_ALLOWANCES,
        ...(u.allowances || {})
      };

      return {
        ...u,
        role: roleLower,
        teamName,
        allowances
      };
    });

    const userMap = new Map(users.map((u) => [u.id, u]));
    const rawRequests = Array.isArray(seed.requests)
      ? seed.requests
      : Array.isArray(seed.leaveRequests)
      ? seed.leaveRequests
      : [];

    const requests = rawRequests.map((req, idx) => {
      const empId = req.employeeId || req.userId || "";
      const emp = userMap.get(empId);
      const days = Number(
        req.days ?? req.workingDays ?? calculateWorkingDays(req.startDate, req.endDate) ?? 1
      );
      const type = String(req.type || req.category || "annual").toLowerCase();
      const status = String(req.status || "pending").toLowerCase();

      return {
        ...req,
        id: req.id || `r${idx + 1}`,
        employeeId: empId,
        userId: empId,
        approverId: req.approverId || emp?.approverId || null,
        memberName: req.memberName || emp?.name || "Member",
        teamId: req.teamId || emp?.teamId || null,
        teamName: req.teamName || emp?.teamName || "",
        type,
        category: type,
        days,
        workingDays: days,
        description: req.description || req.reason || "",
        status,
        reviewerComment:
          req.reviewerComment ??
          req.decisionComment ??
          (status === "pending" ? "Awaiting review" : "")
      };
    });

    const defaultTeamId = teams[0]?.id || "";
    const defaultUser = users.find((u) => u.teamId === defaultTeamId) || users[0] || null;

    return {
      schemaVersion: seed.schemaVersion || 2,
      cycleLabel: seed.cycleLabel || "",
      teams,
      users,
      requests,
      quotes: Array.isArray(seed.quotes) ? seed.quotes : [],
      holidays: Array.isArray(seed.holidays) ? seed.holidays : [],
      celebrations: Array.isArray(seed.celebrations) ? seed.celebrations : [],
      events: Array.isArray(seed.events) ? seed.events : [],
      selectedTeamId: defaultTeamId,
      selectedUserId: defaultUser?.id || "",
      quoteIndex: 0
    };
  }

  async init() {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed && Array.isArray(parsed.users) && parsed.users.length > 0) {
          this.state = parsed;
          return this.state;
        }
      } catch (_) {
        localStorage.removeItem(STORAGE_KEY);
      }
    }

    const seed = await this.fetchSeed();
    this.state = this.normalizeSeed(seed);
    this.persist();
    return this.state;
  }

  persist() {
    if (!this.state) return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
  }

  async resetDemo() {
    localStorage.removeItem(STORAGE_KEY);
    this.state = null;
    return this.init();
  }

  ensureDefaultCredentials() {
    if (!this.state) return;
    const teams = this.state.teams || [];
    const users = this.state.users || [];
    const defaultTeamId = teams[0]?.id || "";
    const defaultUser = users.find((u) => u.teamId === defaultTeamId) || users[0] || null;
    if (defaultTeamId) this.state.selectedTeamId = defaultTeamId;
    if (defaultUser?.id) this.state.selectedUserId = defaultUser.id;
    this.persist();
  }

  getTeams() {
    return this.state?.teams || [];
  }

  getHrUsers() {
    return (this.state?.users || []).filter(
      (u) => String(u.role || "").toLowerCase() === "hr"
    );
  }

  getUsersByTeam(teamId) {
    const users = this.state?.users || [];
    if (!teamId) return users;
    return users.filter((u) => u.teamId === teamId);
  }

  getAllUsers() {
    return this.state?.users || [];
  }

  getActiveUser() {
    const users = this.state?.users || [];
    return users.find((u) => u.id === this.state?.selectedUserId) || users[0] || null;
  }

  getActiveTeam() {
    const teams = this.state?.teams || [];
    const activeUser = this.getActiveUser();
    if (String(activeUser?.role || "").toLowerCase() === "hr" && this.state?.selectedTeamId === "hr-dept") {
      return { id: "hr-dept", name: "HR" };
    }
    const targetTeamId = this.state?.selectedTeamId || activeUser?.teamId;
    if (targetTeamId) {
      return teams.find((t) => t.id === targetTeamId) || null;
    }
    if (String(activeUser?.role || "").toLowerCase() === "hr") {
      return { id: "hr-dept", name: "HR" };
    }
    return teams[0] || null;
  }

  setSelection(teamId, userId) {
    if (!this.state) return;

    if (teamId === "hr-dept") {
      const hrUser = this.getHrUsers()[0];
      this.state.selectedTeamId = "hr-dept";
      if (hrUser) {
        this.state.selectedUserId = hrUser.id;
      }
      this.persist();
      return;
    }

    if (teamId) {
      this.state.selectedTeamId = teamId;
    }

    if (userId) {
      this.state.selectedUserId = userId;
      const user = this.state.users.find((u) => u.id === userId);
      if (user && String(user.role || "").toLowerCase() !== "hr" && user.teamId) {
        this.state.selectedTeamId = user.teamId;
      }
    } else {
      const teamMembers = this.getUsersByTeam(this.state.selectedTeamId);
      if (teamMembers.length > 0 && !teamMembers.some((m) => m.id === this.state.selectedUserId)) {
        this.state.selectedUserId = teamMembers[0].id;
      }
    }

    this.persist();
  }

  getCurrentQuote() {
    const quotes = this.state?.quotes || [];
    if (quotes.length === 0) return null;
    const idx = (this.state?.quoteIndex || 0) % quotes.length;
    return quotes[idx];
  }

  cycleNextQuote() {
    const quotes = this.state?.quotes || [];
    if (quotes.length === 0) return null;
    this.state.quoteIndex = ((this.state?.quoteIndex || 0) + 1) % quotes.length;
    this.persist();
    return this.getCurrentQuote();
  }

  getUserQuotaSummary(userId) {
    const user = (this.state?.users || []).find((u) => u.id === userId) || this.getActiveUser();
    const allowances = { ...DEFAULT_ALLOWANCES, ...(user?.allowances || {}) };
    const requests = (this.state?.requests || []).filter(
      (r) => (r.employeeId || r.userId) === user?.id
    );

    const categories = ["annual", "sick", "casual"];
    const summary = {};

    for (const cat of categories) {
      const total = Number(allowances[cat] ?? DEFAULT_ALLOWANCES[cat] ?? 0);
      let used = 0;
      let pending = 0;

      for (const req of requests) {
        const reqType = String(req.type || req.category || "").toLowerCase();
        if (reqType !== cat) continue;
        const days = Number(req.days ?? req.workingDays ?? 0);
        if (req.status === "approved") used += days;
        else if (req.status === "pending") pending += days;
      }

      const remaining = Math.max(0, total - used - pending);
      summary[cat] = { total, used, pending, remaining };
    }

    return summary;
  }

  getRequestsForUser(userId) {
    const list = (this.state?.requests || []).filter(
      (r) => (r.employeeId || r.userId) === userId
    );
    return [...list].sort((a, b) => (b.startDate || "").localeCompare(a.startDate || ""));
  }

  getRequestById(requestId) {
    return (this.state?.requests || []).find((r) => r.id === requestId) || null;
  }

  getReviewableRequests(reviewerId) {
    const reviewer = (this.state?.users || []).find((u) => u.id === reviewerId);
    if (!reviewer) return [];

    const role = String(reviewer.role || "employee").toLowerCase();
    const allRequests = this.state?.requests || [];
    const usersById = new Map((this.state?.users || []).map((u) => [u.id, u]));

    if (role === "hr") {
      // HR has access to update/review leaves of managers ONLY (never direct employee leaves)
      return allRequests.filter((req) => {
        const ownerId = req.employeeId || req.userId;
        if (ownerId === reviewer.id) return false;
        const owner = usersById.get(ownerId);
        return String(owner?.role || "").toLowerCase() === "manager";
      });
    }

    if (role === "manager") {
      // Managers review and decide leaves of employees on their team
      return allRequests.filter((req) => {
        const ownerId = req.employeeId || req.userId;
        if (ownerId === reviewer.id) return false;
        const owner = usersById.get(ownerId);
        return (
          String(owner?.role || "").toLowerCase() === "employee" &&
          (owner?.teamId === reviewer.teamId || req.approverId === reviewer.id)
        );
      });
    }

    return [];
  }

  reviewLeaveRequest(requestId, decision, comment = "") {
    const reviewer = this.getActiveUser();
    if (!reviewer) {
      return { ok: false, error: "No active reviewer selected." };
    }

    const role = String(reviewer.role || "employee").toLowerCase();
    if (role !== "manager" && role !== "hr") {
      return { ok: false, error: "Only managers and HR can review leave requests." };
    }

    if (decision !== "approved" && decision !== "rejected") {
      return { ok: false, error: "Invalid decision." };
    }

    const cleanComment = (comment || "").trim();
    if (decision === "rejected" && !cleanComment) {
      return { ok: false, error: "A comment is mandatory when rejecting a leave request." };
    }

    const target = (this.state?.requests || []).find((r) => r.id === requestId);
    if (!target) {
      return { ok: false, error: "Leave request not found." };
    }

    const ownerId = target.employeeId || target.userId;
    if (ownerId === reviewer.id) {
      return { ok: false, error: "Cannot review your own request." };
    }

    const owner = (this.state?.users || []).find((u) => u.id === ownerId);
    const ownerRole = String(owner?.role || "employee").toLowerCase();

    if (role === "hr" && ownerRole !== "manager") {
      return { ok: false, error: "HR can only review and update leave requests of managers." };
    }

    if (
      role === "manager" &&
      (ownerRole !== "employee" ||
        (owner?.teamId !== reviewer.teamId && target.approverId !== reviewer.id))
    ) {
      return { ok: false, error: "Managers can only review team employee requests." };
    }

    target.status = decision;
    target.decidedAt = new Date().toISOString();
    target.reviewedBy = reviewer.name;
    target.decisionComment =
      cleanComment ||
      (decision === "approved"
        ? `Approved by ${reviewer.name}`
        : `Rejected by ${reviewer.name}`);
    target.reviewerComment = target.decisionComment;

    this.persist();
    return { ok: true, request: target };
  }

  submitLeaveRequest({ category, startDate, endDate, reason, description }) {
    const user = this.getActiveUser();
    const team = this.getActiveTeam();
    if (!user) {
      return { ok: false, error: "No active profile selected." };
    }

    const trimmedReason = (reason || "").trim();
    const trimmedDescription = (description || "").trim();

    if (!category || !["annual", "sick", "casual"].includes(category)) {
      return { ok: false, error: "Please choose a valid leave category." };
    }

    const startObj = parseIsoDateLocal(startDate);
    const endObj = parseIsoDateLocal(endDate);
    if (!startObj || !endObj) {
      return { ok: false, error: "Please select valid start and end dates." };
    }

    const todayIso = getTodayIsoDate();
    if (startDate < todayIso) {
      return {
        ok: false,
        error: `Start date cannot be in the past (${todayIso} or later is required).`
      };
    }

    if (endObj < startObj) {
      return { ok: false, error: "End date cannot be earlier than start date." };
    }

    const workingDays = calculateWorkingDays(startDate, endDate);
    if (workingDays <= 0) {
      return {
        ok: false,
        error: "Selected dates contain zero Monday–Friday working days."
      };
    }

    if (workingDays > MAX_WORKING_DAYS_PER_REQUEST) {
      return {
        ok: false,
        error: `Maximum ${MAX_WORKING_DAYS_PER_REQUEST} working days of leave are allowed per request (selected: ${workingDays}).`
      };
    }

    if (!trimmedReason) {
      return { ok: false, error: "Please enter a short leave reason." };
    }

    if (!trimmedDescription) {
      return { ok: false, error: "Please enter a multi-line description for your leave request." };
    }

    const userRequests = (this.state?.requests || []).filter(
      (r) => (r.employeeId || r.userId) === user.id && r.status !== "rejected"
    );
    const hasOverlap = userRequests.some((r) =>
      datesOverlap(startDate, endDate, r.startDate, r.endDate)
    );
    if (hasOverlap) {
      return {
        ok: false,
        error: "You already have an active or approved leave request overlapping these dates."
      };
    }

    const quota = this.getUserQuotaSummary(user.id)[category];
    if (workingDays > quota.remaining) {
      return {
        ok: false,
        error: `Requested ${workingDays} working day(s), but only ${quota.remaining} day(s) remain in ${category} leave.`
      };
    }

    const hrUser = (this.state?.users || []).find((u) => u.role === "hr");
    const approverId =
      user.approverId || (user.role === "manager" ? hrUser?.id || null : null);

    const nextSeq = (this.state.requests?.length || 0) + 1;
    const newRequest = {
      id: `r${nextSeq}`,
      employeeId: user.id,
      userId: user.id,
      approverId,
      memberName: user.name,
      teamId: user.teamId || null,
      teamName: user.teamName || team?.name || "",
      type: category,
      category,
      startDate,
      endDate,
      days: workingDays,
      workingDays,
      reason: trimmedReason,
      description: trimmedDescription,
      status: "pending",
      decidedAt: null,
      decisionComment: null,
      reviewerComment: "Submitted for review.",
      createdAt: new Date().toISOString()
    };

    this.state.requests.push(newRequest);
    this.persist();

    return { ok: true, request: newRequest };
  }

  addCentralCalendarItem({ type, date, title }) {
    const activeUser = this.getActiveUser();
    const role = String(activeUser?.role || "").toLowerCase();
    if (role !== "hr") {
      return { ok: false, error: "Only HR can add central holidays or events." };
    }

    const cleanTitle = (title || "").trim();
    if (!date || !parseIsoDateLocal(date)) {
      return { ok: false, error: "Please select a valid date." };
    }
    if (!cleanTitle) {
      return { ok: false, error: "Please enter a title." };
    }

    if (type === "holiday") {
      this.state.holidays = this.state.holidays || [];
      if (this.state.holidays.some((h) => h.date === date)) {
        return { ok: false, error: `A central holiday already exists on ${date}.` };
      }
      this.state.holidays.push({
        date,
        title: cleanTitle,
        type: "holiday",
        addedBy: activeUser.name
      });
    } else if (type === "event") {
      this.state.events = this.state.events || [];
      this.state.events.push({
        date,
        title: cleanTitle,
        type: "event",
        addedBy: activeUser.name
      });
    } else {
      return { ok: false, error: "Invalid item category." };
    }

    this.persist();
    return { ok: true };
  }

  getCalendarEventsForMonth(year, monthZeroIndexed) {
    const prefix = `${year}-${String(monthZeroIndexed + 1).padStart(2, "0")}-`;
    const holidaysMap = {};
    const celebrationsMap = {};
    const eventsMap = {};
    const leavesMap = {};

    for (const h of this.state?.holidays || []) {
      if (h.date && h.date.startsWith(prefix)) {
        holidaysMap[h.date] = h.title || "Office Holiday";
      }
    }

    for (const c of this.state?.celebrations || []) {
      if (c.date && c.date.startsWith(prefix)) {
        celebrationsMap[c.date] = c.title || "Celebration";
      }
    }

    for (const ev of this.state?.events || []) {
      if (ev.date && ev.date.startsWith(prefix)) {
        if (!eventsMap[ev.date]) eventsMap[ev.date] = [];
        eventsMap[ev.date].push(ev.title || "Scheduled Event");
      }
    }

    const activeUser = this.getActiveUser();
    const isHr = String(activeUser?.role || "").toLowerCase() === "hr";
    const viewerTeamId = activeUser?.teamId || this.state?.selectedTeamId || null;

    const teamsById = new Map((this.state?.teams || []).map((t) => [t.id, t.name]));
    const usersById = new Map((this.state?.users || []).map((u) => [u.id, u]));

    for (const req of this.state?.requests || []) {
      if (req.status === "rejected") continue;
      const start = parseIsoDateLocal(req.startDate);
      const end = parseIsoDateLocal(req.endDate);
      if (!start || !end) continue;

      const ownerId = req.employeeId || req.userId;
      const owner = usersById.get(ownerId);
      const reqTeamId = req.teamId || owner?.teamId || null;

      // HR sees leave requests across all teams; others see only their own team
      if (!isHr && viewerTeamId && reqTeamId !== viewerTeamId) {
        continue;
      }

      const memberName = req.memberName || owner?.name || "Member";
      const teamLabel =
        req.teamName ||
        owner?.teamName ||
        (reqTeamId ? teamsById.get(reqTeamId) || "" : "");

      const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
      while (cursor <= end) {
        const iso = formatIsoDate(cursor);
        if (iso.startsWith(prefix)) {
          if (!leavesMap[iso]) leavesMap[iso] = [];
          leavesMap[iso].push({
            member: memberName,
            teamName: teamLabel,
            reason: req.reason,
            status: req.status
          });
        }
        cursor.setDate(cursor.getDate() + 1);
      }
    }

    return { holidaysMap, celebrationsMap, eventsMap, leavesMap };
  }

  getThreeMonthLeaveDistribution(baseYear, baseMonthZeroIndexed) {
    const monthNames = [
      "January", "February", "March", "April", "May", "June",
      "July", "August", "September", "October", "November", "December"
    ];

    const activeUser = this.getActiveUser();
    const isHr = String(activeUser?.role || "").toLowerCase() === "hr";
    const viewerTeamId = activeUser?.teamId || this.state?.selectedTeamId || null;

    const teamsById = new Map((this.state?.teams || []).map((t) => [t.id, t.name]));
    const usersById = new Map((this.state?.users || []).map((u) => [u.id, u]));

    return [-1, 0, 1].map((offset, idx) => {
      const ref = new Date(baseYear, baseMonthZeroIndexed + offset, 1);
      const y = ref.getFullYear();
      const m = ref.getMonth();
      const mShort = monthNames[m].slice(0, 3);
      const label = `${monthNames[m]} ${y}`;
      const prefix = `${y}-${String(m + 1).padStart(2, "0")}-`;

      const grouped = new Map();
      for (const req of this.state?.requests || []) {
        // Only approved leave requests appear in the 3-month pie chart
        if (String(req.status || "").toLowerCase() !== "approved") continue;

        const ownerId = req.employeeId || req.userId;
        const owner = usersById.get(ownerId);
        const reqTeamId = req.teamId || owner?.teamId || null;

        if (!isHr && viewerTeamId && reqTeamId !== viewerTeamId) {
          continue;
        }

        const overlapsMonth =
          (req.startDate && req.startDate.startsWith(prefix)) ||
          (req.endDate && req.endDate.startsWith(prefix));
        if (!overlapsMonth) continue;

        const memberName = req.memberName || owner?.name || "Member";
        const teamLabel =
          req.teamName ||
          owner?.teamName ||
          (reqTeamId ? teamsById.get(reqTeamId) || "" : "");
        const days = Number(req.days ?? req.workingDays ?? 1);

        const existing = grouped.get(memberName);
        if (!existing) {
          grouped.set(memberName, {
            name: memberName,
            teamName: teamLabel,
            days,
            startDate: req.startDate,
            endDate: req.endDate,
            reason: req.reason
          });
        } else {
          existing.days += days;
          if (req.startDate < existing.startDate) existing.startDate = req.startDate;
          if (req.endDate > existing.endDate) existing.endDate = req.endDate;
        }
      }

      return {
        key: `m-${idx}`,
        label,
        shortLabel: mShort,
        isCurrent: offset === 0,
        colleagues: Array.from(grouped.values())
      };
    });
  }
}