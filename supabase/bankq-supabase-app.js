
/* BankQ shared Supabase integration.
 * All client-side operations use the public anon/publishable key and Supabase RLS.
 * Never put service_role keys in this file.
 */
(() => {
  const db = () => window.bankqSupabase;
  const byId = id => document.getElementById(id);

  const page = (() => {
    const t = document.title.toLowerCase();
    if (t.includes("know before")) return "welcome";
    if (t.includes("sign in")) return "signin";
    if (t.includes("create account")) return "signup";
    if (t.includes("home dashboard")) return "home";
    if (t.includes("find a branch")) return "branches";
    if (t.includes("qr check-in")) return "checkin";
    if (t.includes("queue feedback")) return "feedback";
    if (t.includes("rewards")) return "rewards";
    if (t.includes("visit history")) return "history";
    if (t.includes("profile")) return "profile";
    return "unknown";
  })();

  const state = { user: null, branch: null };

  const status = (message, isError = false) => {
    let el = byId("bankq-live-status");

    if (!el) {
      el = document.createElement("div");
      el.id = "bankq-live-status";
      el.style.cssText = "margin:12px 0;padding:10px 12px;border-radius:10px;background:#eef5ff;color:#173a68;font:13px/1.4 system-ui";
      const target = document.querySelector("main") || document.body;
      target.prepend(el);
    }

    el.textContent = message;
    el.style.background = isError ? "#fff0f0" : "#eef5ff";
    el.style.color = isError ? "#8a1c1c" : "#173a68";
  };

  const escapeHTML = s => String(s ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));

  const requireClient = () => {
    if (!db()) {
      throw new Error("Supabase is not configured. Add your public anon/publishable key to supabase-config.js.");
    }
    return db();
  };

  const requireUser = async () => {
    const client = requireClient();
    const { data: { user } } = await client.auth.getUser();

    if (!user) {
      throw new Error("Please sign in to use BankQ data features.");
    }

    state.user = user;
    return user;
  };

  const authUI = () => {
    const client = db();

    if (!client) {
      status("BankQ cannot connect to Supabase. Check the public project key in supabase-config.js.", true);
      return;
    }

    if (page !== "signin" && page !== "signup") return;

    const form = byId("bankq-auth-form");
    if (!form) return;

    const message = byId("bankq-auth-message");
    const say = text => {
      if (message) message.textContent = text;
    };

    form.addEventListener("submit", async event => {
      event.preventDefault();

      const email = byId("bankq-auth-email")?.value.trim();
      const password = byId("bankq-auth-password")?.value || "";
      const name = byId("bankq-auth-name")?.value.trim() || "";
      const submit = form.querySelector('[type="submit"]');

      if (submit) {
        submit.disabled = true;
        submit.textContent = page === "signup" ? "Creating account…" : "Signing in…";
      }

      try {
        if (!email || !password) {
          throw new Error("Enter your email and password.");
        }

        if (page === "signup") {
          if (!name) throw new Error("Enter your full name.");
          if (password.length < 8) {
            throw new Error("Use a password with at least 8 characters.");
          }

          const { data, error } = await client.auth.signUp({
            email,
            password,
            options: { data: { full_name: name } }
          });

          if (error) throw error;

          if (data.session) {
            say("Account created. Opening your BankQ dashboard…");
            location.replace("bankq_home_dashboard.html");
          } else {
            say("Account created. Please check your email to confirm your address, then sign in.");
          }
        } else {
          const { error } = await client.auth.signInWithPassword({
            email,
            password
          });

          if (error) throw error;

          say("Signed in. Opening your BankQ dashboard…");
          location.replace("bankq_home_dashboard.html");
        }
      } catch (error) {
        say(error.message || "Unable to complete this action. Please try again.");
      } finally {
        if (submit) {
          submit.disabled = false;
          submit.textContent = page === "signup" ? "Create Account" : "Sign In";
        }
      }
    });
  };

  const loadBranches = async () => {
    const client = requireClient();
    const all = [];
    const pageSize = 500;

    for (let from = 0; ; from += pageSize) {
      const { data, error } = await client
        .from("branches")
        .select("id,bank_name,branch_name,address,city,state,is_active")
        .order("bank_name", { ascending: true })
        .range(from, from + pageSize - 1);

      if (error) throw error;

      const batch = data || [];
      all.push(...batch);

      if (batch.length < pageSize) break;
    }

    return all.filter(b => b.is_active !== false);
  };

  const selectedBranchId = () =>
    localStorage.getItem("bankq_selected_branch_id");

  const setSelectedBranch = branch => {
    state.branch = branch;

    if (branch?.id) {
      localStorage.setItem("bankq_selected_branch_id", branch.id);
    }
  };

  const pickBranch = async () => {
    const branches = await loadBranches();

    if (!branches.length) {
      throw new Error("No participating branches are available yet. Add branch records in Supabase.");
    }

    const current = selectedBranchId();
    const branch = branches.find(b => String(b.id) === String(current)) || branches[0];

    setSelectedBranch(branch);
    return branch;
  };

  const normalizeSearch = value => String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

  const branchText = b =>
    [b.bank_name, b.branch_name, b.address, b.city, b.state]
      .filter(Boolean)
      .join(" ");

  const getCoordinates = b => {
    const lat = Number(b.latitude ?? b.lat);
    const lng = Number(b.longitude ?? b.lng ?? b.lon);

    return Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      Math.abs(lat) <= 90 &&
      Math.abs(lng) <= 180 &&
      (b.latitude != null || b.lat != null) &&
      (b.longitude != null || b.lng != null || b.lon != null)
      ? { lat, lng }
      : null;
  };

  const distanceKm = (a, b) => {
    const rad = n => n * Math.PI / 180;
    const dLat = rad(b.lat - a.lat);
    const dLng = rad(b.lng - a.lng);

    const x = Math.sin(dLat / 2) ** 2 +
      Math.cos(rad(a.lat)) *
      Math.cos(rad(b.lat)) *
      Math.sin(dLng / 2) ** 2;

    return 6371 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
  };

  const getQueueLevels = async branches => {
    const client = requireClient();
    const since = new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString();

    const { data, error } = await client
      .from("queue_reports")
      .select("branch_id,crowd_level,created_at")
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(1000);

    if (error) {
      console.warn("BankQ: queue summaries could not be loaded.", error);
      return {};
    }

    const validIds = new Set(branches.map(b => String(b.id)));
    const latest = {};

    (data || []).forEach(r => {
      const id = String(r.branch_id);
      if (validIds.has(id) && !latest[id]) latest[id] = r;
    });

    return latest;
  };

  const branchCardHTML = (b, report, userLocation) => {
    const name = [b.bank_name, b.branch_name].filter(Boolean).join(" — ") || "Bank branch";
    const address = [b.address, b.city, b.state].filter(Boolean).join(", ");
    const coords = getCoordinates(b);
    const km = (coords && userLocation) ? distanceKm(userLocation, coords) : null;
    const rawLevel = report?.crowd_level || "";

    const level = rawLevel
      ? rawLevel.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase())
      : "No recent data";

    const key = rawLevel.toLowerCase();

    const cls = key.includes("low") ? "low" :
      key.includes("high") || key.includes("busy") || key.includes("heavy") ? "high" :
      key.includes("moderate") || key.includes("medium") ? "moderate" : "stale";

    const updated = report?.created_at ? new Date(report.created_at) : null;

    const freshness = updated && !Number.isNaN(updated.getTime())
      ? `Updated ${updated.toLocaleString([], {
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit"
        })}`
      : "Awaiting customer reports";

    const distanceText = km !== null
      ? `${km.toFixed(1)} km away`
      : [b.city, b.state].filter(Boolean).join(", ");

    return `<article class="branch" tabindex="0" role="button" data-branch-id="${escapeHTML(b.id)}" aria-label="Select ${escapeHTML(name)}">
      <div class="bankthumb" aria-hidden="true">▥</div>
      <div class="details">
        <strong>${escapeHTML(name)}</strong>
        <div class="meta">
          ${escapeHTML(address || "Address not provided")}<br>
          📍 ${escapeHTML(distanceText || "Location not provided")}<br>
          <span>${escapeHTML(freshness)}</span>
        </div>
      </div>
      <div class="statuscard ${cls}">
        <small>Queue Status</small>
        <b>${escapeHTML(level)}</b>
        <span class="bars">${cls === "low" ? "▂ ▅ ▇" : cls === "high" ? "▇ ▇ ▇" : cls === "moderate" ? "▂ ▅ ▇" : "— — —"}</span>
      </div>
    </article>`;
  };

  const refreshBranchesPage = async () => {
    const list = byId("branches");
    if (!list) return;

    const search = byId("search");
    const bankFilter = byId("bankFilter");
    const stateFilter = byId("stateFilter");
    const cityFilter = byId("cityFilter");
    const count = byId("count");
    const hints = byId("searchHints");
    const feedback = byId("searchFeedback");
    const clear = byId("clearSearch");

    let branches = [];
    let reports = {};
    let userLocation = null;
    let sortMode = "distance";

    const sort = byId("sort");

    const fillFilter = (select, values, label) => {
      if (!select) return;

      const current = select.value;

      select.innerHTML = `<option value="">${label}</option>` +
        values.filter(Boolean)
          .sort((a, b) => a.localeCompare(b))
          .map(v => `<option value="${escapeHTML(v)}">${escapeHTML(v)}</option>`)
          .join("");

      if (values.includes(current)) select.value = current;
    };

    const setupFilters = () => {
      fillFilter(
        bankFilter,
        [...new Set(branches.map(b => b.bank_name).filter(Boolean))],
        "All banks"
      );

      fillFilter(
        stateFilter,
        [...new Set(branches.map(b => b.state).filter(Boolean))],
        "All states"
      );

      fillFilter(
        cityFilter,
        [...new Set(branches.map(b => b.city).filter(Boolean))],
        "All cities"
      );
    };

    const rank = (b, q) => {
      if (!q) return 0;

      const bank = normalizeSearch(b.bank_name);
      const branch = normalizeSearch(b.branch_name);
      const city = normalizeSearch(b.city);
      const stateName = normalizeSearch(b.state);
      const all = normalizeSearch(branchText(b));

      if (bank === q || branch === q || `${bank} ${branch}` === q) return 100;
      if (bank.startsWith(q) || branch.startsWith(q)) return 80;
      if (city === q || stateName === q) return 75;

      const tokens = q.split(" ").filter(Boolean);
      const hits = tokens.filter(t => all.includes(t)).length;

      return hits === tokens.length ? 60 + hits : hits ? hits * 10 : 0;
    };

    const render = () => {
      const q = normalizeSearch(search?.value);
      const selectedBank = bankFilter?.value || "";
      const selectedState = stateFilter?.value || "";
      const selectedCity = cityFilter?.value || "";

      let results = branches
        .map(b => ({ ...b, _rank: rank(b, q) }))
        .filter(b =>
          (!q || b._rank > 0) &&
          (!selectedBank || b.bank_name === selectedBank) &&
          (!selectedState || b.state === selectedState) &&
          (!selectedCity || b.city === selectedCity)
        );

      if (sortMode === "name") {
        results.sort((a, b) =>
          `${a.bank_name} ${a.branch_name}`.localeCompare(`${b.bank_name} ${b.branch_name}`)
        );
      } else if (sortMode === "relevance" && q) {
        results.sort((a, b) => b._rank - a._rank);
      } else if (sortMode === "distance" && userLocation) {
        results.sort((a, b) => {
          const ca = getCoordinates(a);
          const cb = getCoordinates(b);

          return (ca ? distanceKm(userLocation, ca) : Infinity) -
            (cb ? distanceKm(userLocation, cb) : Infinity);
        });
      } else if (q) {
        results.sort((a, b) => b._rank - a._rank);
      }

      if (count) count.textContent = String(results.length);
      if (clear) clear.hidden = !(search?.value || "").length;

      if (feedback) {
        feedback.textContent = q
          ? `${results.length} matching branch${results.length === 1 ? "" : "es"} found. Try a bank, branch, street, city or state.`
          : `${branches.length} branches in the directory. Search by bank, branch, address, city or state.`;
      }

      if (!results.length) {
        list.innerHTML = `<div class="branch-empty"><b>No matching branches found</b><p>Try a shorter search, check the spelling, or clear one of the filters.</p></div>`;
        return;
      }

      list.innerHTML = results
        .map(b => branchCardHTML(b, reports[String(b.id)], userLocation))
        .join("");

      list.querySelectorAll(".branch").forEach(card => {
        const select = () => {
          const b = branches.find(x => String(x.id) === card.dataset.branchId);
          if (!b) return;

          setSelectedBranch(b);
          status(`${b.bank_name || "Bank"} — ${b.branch_name || "Branch"} selected. Opening dashboard…`);
          location.href = "bankq_home_dashboard.html";
        };

        card.addEventListener("click", select);

        card.addEventListener("keydown", e => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            select();
          }
        });
      });
    };

    const suggest = () => {
      if (!hints || !search) return;

      const q = normalizeSearch(search.value);

      if (q.length < 2) {
        hints.hidden = true;
        hints.innerHTML = "";
        return;
      }

      const matches = branches
        .map(b => ({ b, score: rank(b, q) }))
        .filter(x => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 5);

      if (!matches.length) {
        hints.hidden = true;
        return;
      }

      hints.innerHTML = matches.map(({ b }) =>
        `<button type="button" data-suggest-id="${escapeHTML(b.id)}"><b>${escapeHTML([b.bank_name, b.branch_name].filter(Boolean).join(" — "))}</b><small>${escapeHTML([b.city, b.state].filter(Boolean).join(", "))}</small></button>`
      ).join("");

      hints.hidden = false;

      hints.querySelectorAll("[data-suggest-id]").forEach(btn =>
        btn.addEventListener("click", () => {
          const b = branches.find(x => String(x.id) === btn.dataset.suggestId);

          if (b) {
            search.value = [b.bank_name, b.branch_name].filter(Boolean).join(" ");
            hints.hidden = true;
            render();
          }
        })
      );
    };

    try {
      list.innerHTML = `<div class="branch-empty"><b>Loading branches…</b><p>Getting the latest branch directory from Supabase.</p></div>`;

      branches = await loadBranches();
      reports = await getQueueLevels(branches);

      setupFilters();
      render();

      if (!branches.length) {
        list.innerHTML = `<div class="branch-empty"><b>No branches available yet</b><p>Branch records will appear here after they are added to the BankQ directory.</p></div>`;
      }

      if (search) {
        search.addEventListener("input", () => {
          render();
          suggest();
        });

        search.addEventListener("keydown", e => {
          if (e.key === "Escape" && hints) hints.hidden = true;

          if (e.key === "Enter" && hints && !hints.hidden) {
            const first = hints.querySelector("button");
            first?.click();
          }
        });
      }

      clear?.addEventListener("click", () => {
        if (search) search.value = "";
        if (hints) hints.hidden = true;
        render();
        search?.focus();
      });

      [bankFilter, stateFilter, cityFilter].forEach(el =>
        el?.addEventListener("change", render)
      );

      sort?.addEventListener("change", () => {
        sortMode = sort.value;
        render();
      });

      byId("locate")?.addEventListener("click", () => {
        if (!navigator.geolocation) {
          if (feedback) feedback.textContent = "Location is not available in this browser.";
          return;
        }

        const button = byId("locate");
        button.disabled = true;
        button.textContent = "Finding location…";

        navigator.geolocation.getCurrentPosition(pos => {
          userLocation = {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude
          };

          sortMode = "distance";
          if (sort) sort.value = "distance";

          button.disabled = false;
          button.textContent = "📍 Location Found";
          render();

          const located = branches.some(b => getCoordinates(b));

          if (feedback) {
            feedback.textContent = located
              ? "Showing branches sorted by distance."
              : "Your location is ready, but branch coordinates have not yet been added to the directory; distance sorting will activate when they are available.";
          }
        }, err => {
          button.disabled = false;
          button.textContent = "📍 Use My Location";

          if (feedback) {
            feedback.textContent = err.code === 1
              ? "Location permission was denied. You can still search by bank, city or state."
              : "Could not get your location. You can still search by bank, city or state.";
          }
        }, {
          enableHighAccuracy: true,
          timeout: 12000,
          maximumAge: 60000
        });
      });

      byId("viewmap")?.addEventListener("click", () => {
        const q = search?.value.trim() || "bank branches near me";

        const url = userLocation
          ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}&center=${userLocation.lat},${userLocation.lng}`
          : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;

        window.open(url, "_blank", "noopener");
      });

      status(`${branches.length} branch record(s) loaded from Supabase.`);
    } catch (e) {
      list.innerHTML = `<div class="branch-empty"><b>Could not load branches</b><p>${escapeHTML(e.message || "Check your Supabase connection and branch-table permissions.")}</p></div>`;
      status(e.message || "Unable to load branches.", true);
    }
  };

  /* LOAD QUEUE SUMMARY INCLUDING ESTIMATED HEAD COUNT */
  const loadQueueSummary = async branchId => {
    const client = requireClient();

    // Only use customer reports from the last 6 hours.
    const since = new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString();

    const { data, error } = await client
      .from("queue_reports")
      .select("crowd_level,waiting_time_minutes,people_ahead,created_at")
      .eq("branch_id", branchId)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) throw error;

    const reports = data || [];
    const latest = reports[0] || null;

    const raw = String(latest?.crowd_level || "")
      .toLowerCase()
      .replace(/[_-]+/g, " ")
      .trim();

    const levelMap = {
      low: "Low",
      moderate: "Moderate",
      medium: "Moderate",
      high: "High",
      veryhigh: "Very High",
      "very high": "Very High"
    };

    const level = latest
      ? (levelMap[raw] || raw.replace(/\b\w/g, c => c.toUpperCase()) || "Reported")
      : "No recent data";

    const times = reports
      .map(r => Number(r.waiting_time_minutes))
      .filter(n => Number.isFinite(n) && n >= 0);

    const waiting = times.length
      ? Math.round(times.reduce((a, b) => a + b, 0) / times.length)
      : null;

    const headCounts = reports
      .map(r => Number(r.people_ahead))
      .filter(n => Number.isFinite(n) && n >= 0)
      .map(n => Math.floor(n) + 1)
      .sort((a, b) => a - b);

    let estimatedHeadCount = null;

    if (headCounts.length) {
      const mid = Math.floor(headCounts.length / 2);

      estimatedHeadCount = headCounts.length % 2
        ? headCounts[mid]
        : Math.round((headCounts[mid - 1] + headCounts[mid]) / 2);
    }

    return {
      count: reports.length,
      level,
      updated: latest?.created_at || null,
      waiting,
      estimatedHeadCount
    };
  };

  const start = async () => {
    try {
      if (page === "branches") {
        await refreshBranchesPage();
        return;
      }

      const user = await requireUser();
      authUI();

      if (byId("bankq-signout")) {
        byId("bankq-signout").style.display = "inline-block";
      }

      await ensureProfile(user);

      if (page === "home") await refreshHome();
      if (page === "checkin") await refreshCheckin();
      if (page === "feedback") await setupFeedback();
      if (page === "rewards") await refreshRewards();
      if (page === "history") await refreshHistory("all");
      if (page === "profile") await refreshProfile();

    } catch (e) {
      status(e.message || "Unable to load BankQ data.", true);
    }
  };

  const ensureProfile = async user => {
    const client = requireClient();

    const { error } = await client.from("profiles").upsert({
      id: user.id,
      full_name: user.user_metadata?.full_name || null
    }, {
      onConflict: "id",
      ignoreDuplicates: true
    });

    if (error) throw error;
  };

  /* DASHBOARD */
  const refreshHome = async () => {
    const branch = await pickBranch();

    if (byId("branchName")) {
      byId("branchName").textContent =
        `${branch.bank_name || "Bank"} — ${branch.branch_name || "Branch"}`;
    }

    const summary = await loadQueueSummary(branch.id);

    const levelEl = byId("queueLevel");
    const descEl = byId("queueDescription");
    const waitingEl = byId("waitingTime");
    const countEl = byId("reportCount");
    const headCountEl = byId("estimatedHeadCount");
    const updatedEl = byId("lastUpdated");
    const noteEl = byId("dashboardNote");

    if (levelEl) levelEl.textContent = summary.level;

    if (descEl) {
      descEl.textContent = summary.count
        ? "Based on recent customer reports"
        : "No customer reports in the last 6 hours";
    }

    if (waitingEl) {
      waitingEl.textContent = summary.waiting === null
        ? "Not available"
        : `About ${summary.waiting} min`;
    }

    if (headCountEl) {
      headCountEl.textContent = summary.estimatedHeadCount === null
        ? "—"
        : `~${summary.estimatedHeadCount}`;
    }

    if (countEl) {
      countEl.textContent =
        `${summary.count} report${summary.count === 1 ? "" : "s"}`;
    }

    if (updatedEl) {
      updatedEl.textContent = summary.updated
        ? `Last updated: ${new Date(summary.updated).toLocaleString()}`
        : "No recent update";
    }

    if (noteEl) {
      noteEl.textContent =
        "Queue information is based on recent customer reports, not a live queue sensor.";
    }

    const branchButton = byId("branchSelect");

    if (branchButton) {
      branchButton.onclick = () =>
        location.href = "bankq_find_a_branch.html";
    }

    const checkinButton = byId("checkin");

    if (checkinButton) {
      checkinButton.onclick = () =>
        location.href = "bankq_qr_checkin.html";
    }

    status(summary.count
      ? `Showing ${summary.count} recent customer report(s) for ${branch.bank_name} — ${branch.branch_name}.`
      : `No recent queue reports are available for ${branch.bank_name} — ${branch.branch_name}.`);
  };

  /* QR CHECK-IN */
  const refreshCheckin = async () => {
    const form = byId("bankq-qr-verify");
    const tokenInput = byId("bankq-qr-token");
    const startButton = byId("refresh");
    const stopButton = byId("bankq-qr-stop");
    const video = byId("bankq-qr-video");
    const placeholder = byId("bankq-scan-placeholder");
    const scanStatus = byId("bankq-scan-status");

    let cameraStream = null;
    let scanFrame = null;
    let detector = null;
    let scanning = false;
    let jsQRFunction = null;
    let verificationInProgress = false;

    const sayScan = (message, isError = false) => {
      if (scanStatus) {
        scanStatus.textContent = message;
        scanStatus.style.color = isError ? "#b42318" : "#586e8c";
      }

      status(message, isError);
    };

    const stopScanner = () => {
      scanning = false;

      if (scanFrame !== null) {
        cancelAnimationFrame(scanFrame);
        scanFrame = null;
      }

      if (cameraStream) {
        cameraStream.getTracks().forEach(track => track.stop());
        cameraStream = null;
      }

      if (video) {
        video.pause();
        video.srcObject = null;
        video.style.cssText = "";
        video.style.display = "none";
      }

      if (placeholder) {
        placeholder.hidden = false;
        placeholder.style.display = "";
      }

      if (stopButton) stopButton.hidden = true;

      if (startButton) {
        startButton.disabled = false;
        startButton.textContent = "▦  Start camera scanner";
      }
    };

    const extractToken = rawValue => {
      const raw = String(rawValue || "").trim();
      if (!raw) return "";

      try {
        const parsed = JSON.parse(raw);

        if (typeof parsed === "string") return parsed.trim();

        if (parsed && typeof parsed === "object") {
          const candidate =
            parsed.token ||
            parsed.qr_token ||
            parsed.branch_token;

          if (candidate) return String(candidate).trim();
        }
      } catch (_) {}

      try {
        const url = new URL(raw);

        const candidate =
          url.searchParams.get("token") ||
          url.searchParams.get("qr_token") ||
          url.searchParams.get("branch_token");

        if (candidate) return candidate.trim();
      } catch (_) {}

      return raw;
    };

    const loadJsQR = async () => {
      if (typeof window.jsQR === "function") {
        jsQRFunction = window.jsQR;
        return jsQRFunction;
      }

      await new Promise((resolve, reject) => {
        const existing = document.querySelector(
          'script[data-bankq-jsqr="true"]'
        );

        if (existing) {
          if (typeof window.jsQR === "function") return resolve();

          existing.addEventListener("load", resolve, { once: true });
          existing.addEventListener("error", reject, { once: true });
          return;
        }

        const script = document.createElement("script");
        script.src = "https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js";
        script.async = true;
        script.dataset.bankqJsqr = "true";

        script.onload = resolve;

        script.onerror = () => reject(
          new Error("The QR scanning library could not load. Check your internet connection or enter the token manually.")
        );

        document.head.appendChild(script);
      });

      if (typeof window.jsQR !== "function") {
        throw new Error("QR scanning is not available in this browser. Please enter the branch token manually.");
      }

      jsQRFunction = window.jsQR;
      return jsQRFunction;
    };

    const verifyToken = async rawToken => {
      if (verificationInProgress) return;

      const token = extractToken(rawToken);

      if (!token) {
        sayScan("No QR token was detected. Point the camera at the BankQ branch QR code and try again.", true);
        return;
      }

      verificationInProgress = true;

      if (startButton) startButton.disabled = true;
      if (tokenInput) tokenInput.value = token;

      sayScan("QR code detected. Verifying your branch visit…");

      try {
        const client = requireClient();
        await requireUser();

        const { data, error } = await client.functions.invoke(
          "verify-branch-qr",
          { body: { token } }
        );

        if (error) throw error;

        if (!data || data.success === false) {
          throw new Error(
            data?.message || "The branch QR code could not be verified."
          );
        }

        if (data.checkin_id) {
          sessionStorage.setItem(
            "bankq_verified_checkin_id",
            data.checkin_id
          );
        }

        if (data.branch) {
          sessionStorage.setItem(
            "bankq_verified_branch",
            JSON.stringify(data.branch)
          );
        }

        stopScanner();

        const branchName = data.branch
          ? [
              data.branch.bank_name,
              data.branch.branch_name
            ].filter(Boolean).join(" — ")
          : "Participating branch";

        sayScan(
          `${data.message || "Check-in verified successfully."} ${branchName ? "Branch: " + branchName + "." : ""} Your visit has been recorded.`
        );

      } catch (error) {
        stopScanner();
        sayScan(
          error.message || "QR verification failed. Please try again.",
          true
        );
      } finally {
        verificationInProgress = false;

        if (startButton) {
          startButton.disabled = false;
        }
      }
    };

    if (form) {
      form.onsubmit = async event => {
        event.preventDefault();
        await verifyToken(tokenInput?.value || "");
      };
    }

    if (stopButton) {
      stopButton.onclick = () => {
        stopScanner();
        sayScan("Camera scanner stopped. You can start it again or enter the QR token manually.");
      };
    }

    if (startButton) {
      startButton.onclick = async () => {
        if (scanning) return;

        if (!navigator.mediaDevices?.getUserMedia) {
          sayScan("This browser cannot access the camera. Open BankQ using a supported browser over HTTPS, or enter the branch token manually.", true);
          return;
        }

        if (!window.isSecureContext) {
          sayScan("Camera access requires a secure HTTPS connection (or localhost). Open the deployed BankQ HTTPS address and try again.", true);
          return;
        }

        if (!video) {
          sayScan("The camera preview element is missing from this page. Please check the QR Check-in HTML.", true);
          return;
        }

        try {
          startButton.disabled = true;
          startButton.textContent = "Opening camera…";

          sayScan("Requesting camera permission…");

          // Request the camera first.
          cameraStream = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: {
              facingMode: { ideal: "environment" },
              width: { ideal: 1280 },
              height: { ideal: 720 }
            }
          });

          // Force the live preview to occupy the QR frame.
          const qrFrame = video.closest(".qr");

          if (qrFrame) {
            qrFrame.style.position = "relative";
            qrFrame.style.overflow = "hidden";
            qrFrame.style.display = "block";
          }

          video.hidden = false;
          video.removeAttribute("hidden");
          video.setAttribute("playsinline", "");
          video.setAttribute("autoplay", "");
          video.muted = true;
          video.srcObject = cameraStream;

          // Explicitly override styles that may hide the video.
          video.style.cssText = `
            display: block !important;
            position: absolute;
            inset: 0;
            width: 100%;
            height: 100%;
            max-width: none;
            max-height: none;
            object-fit: cover;
            border-radius: 3px;
            z-index: 2;
            background: #000;
          `;

          // Remove the placeholder from the visible layout.
          if (placeholder) {
            placeholder.hidden = true;
            placeholder.style.display = "none";
          }

          // Wait for actual camera dimensions.
          if (video.readyState < HTMLMediaElement.HAVE_METADATA) {
            await new Promise((resolve, reject) => {
              const timeout = setTimeout(() => {
                reject(
                  new Error("The camera opened, but the video preview did not initialise. Please stop the scanner and try again.")
                );
              }, 10000);

              video.addEventListener("loadedmetadata", () => {
                clearTimeout(timeout);
                resolve();
              }, { once: true });

              video.addEventListener("error", () => {
                clearTimeout(timeout);
                reject(
                  new Error("The camera video preview could not be displayed.")
                );
              }, { once: true });
            });
          }

          await video.play();

          if (!video.videoWidth || !video.videoHeight) {
            throw new Error("The camera is connected, but no live video frames are available. Check camera permission and try again.");
          }

          // Use native QR detection when supported.
          if ("BarcodeDetector" in window) {
            try {
              const formats =
                await window.BarcodeDetector.getSupportedFormats();

              if (formats.includes("qr_code")) {
                detector = new window.BarcodeDetector({
                  formats: ["qr_code"]
                });
              }
            } catch (_) {
              detector = null;
            }
          }

          // Use jsQR as a fallback.
          if (!detector) {
            await loadJsQR();
          }

          scanning = true;

          if (stopButton) stopButton.hidden = false;

          startButton.textContent = "Camera scanner is active";

          sayScan("Camera is active. Hold the BankQ QR code steady inside the frame.");

          const canvas = document.createElement("canvas");
          const context = canvas.getContext("2d", {
            willReadFrequently: true
          });

          const scan = async () => {
            if (
              !scanning ||
              !video ||
              video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA
            ) {
              if (scanning) {
                scanFrame = requestAnimationFrame(scan);
              }
              return;
            }

            try {
              let decoded = null;

              if (detector) {
                const codes = await detector.detect(video);

                if (codes.length) {
                  decoded = codes[0].rawValue;
                }

              } else if (jsQRFunction) {
                const width = video.videoWidth;
                const height = video.videoHeight;

                if (width && height) {
                  canvas.width = width;
                  canvas.height = height;

                  context.drawImage(
                    video,
                    0,
                    0,
                    width,
                    height
                  );

                  const frame = context.getImageData(
                    0,
                    0,
                    width,
                    height
                  );

                  const result = jsQRFunction(
                    frame.data,
                    width,
                    height,
                    { inversionAttempts: "attemptBoth" }
                  );

                  if (result?.data) {
                    decoded = result.data;
                  }
                }
              }

              if (decoded) {
                scanning = false;
                await verifyToken(decoded);
                return;
              }

            } catch (error) {
              console.warn("BankQ QR scan frame failed:", error);
            }

            if (scanning) {
              scanFrame = requestAnimationFrame(scan);
            }
          };

          scanFrame = requestAnimationFrame(scan);

        } catch (error) {
          stopScanner();

          const message = error?.name === "NotAllowedError"
            ? "Camera permission was denied. Allow camera access for this site in your browser settings, then try again."
            : error?.name === "NotFoundError"
              ? "No camera was found on this device. You can enter the branch token manually."
              : error?.name === "NotReadableError"
                ? "The camera is already being used by another app. Close other camera apps and try again."
                : (error.message || "Unable to open the camera. Check browser permissions and try again.");

          sayScan(message, true);

        } finally {
          if (!scanning && !cameraStream && startButton) {
            startButton.disabled = false;
            startButton.textContent = "▦  Start camera scanner";
          }
        }
      };
    }

    window.addEventListener("pagehide", stopScanner, { once: true });

    sayScan("Ready. Start the camera scanner or enter the branch QR token manually.");
  };

  /* QUEUE FEEDBACK */
  const setupFeedback = async () => {
    const branch = await pickBranch();

    window.bankqSaveQueueReport = async payload => {
      const client = requireClient();
      const user = await requireUser();

      const rawCrowd = String(payload.crowd_level || "").toLowerCase();

      const crowd = rawCrowd === "very high"
        ? "very_high"
        : rawCrowd.replace(/\s+/g, "_");

      const { error } = await client.from("queue_reports").insert({
        user_id: user.id,
        branch_id: branch.id,
        people_ahead: payload.people_ahead,
        crowd_level: crowd,
        service_speed: payload.service_speed || null,
        queue_moving: payload.queue_moving || null,
        comment: payload.comment || null
      });

      if (error) throw error;

      return true;
    };

    status(
      `Queue feedback is ready to save for ${branch.bank_name} — ${branch.branch_name}. Complete the existing questionnaire and submit.`
    );
  };

  /* REWARDS */
  const refreshRewards = async () => {
    const client = requireClient();
    const user = await requireUser();

    const { data, error } = await client
      .from("reward_transactions")
      .select("points,reason,created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) throw error;

    const rows = data || [];

    const {
      data: profile,
      error: profileError
    } = await client
      .from("profiles")
      .select("reward_points")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError) throw profileError;

    const total = (Number(profile?.reward_points) || 0) +
      rows.reduce((sum, r) => sum + r.points, 0);

    const balanceEl = document.querySelector(".balance");

    if (balanceEl) {
      balanceEl.textContent = String(total);
    }

    status(
      `Your saved rewards: ${total} points across ${rows.length} transaction(s).`
    );

    const host = document.createElement("div");

    host.style.cssText =
      "padding:12px;border:1px solid #e0e8f2;border-radius:12px;margin:12px 0";

    host.innerHTML = `<h3>Points history</h3>${rows.length
      ? rows.map(r => `<p>${escapeHTML(r.reason)} · <b>${r.points > 0 ? "+" : ""}${r.points} pts</b><small style="display:block;color:#718096">${new Date(r.created_at).toLocaleString()}</small></p>`).join("")
      : "<p>No reward transactions yet.</p>"}`;

    (document.querySelector("main") || document.body).appendChild(host);
  };

  /* VISIT HISTORY */
  const refreshHistory = async filter => {
    const client = requireClient();
    const user = await requireUser();

    let q = client
      .from("checkins")
      .select("id,branch_id,checked_in_at,verification_status,branches(bank_name,branch_name,address,city,state)")
      .eq("user_id", user.id)
      .order("checked_in_at", { ascending: false })
      .limit(100);

    const now = new Date();

    if (filter === "month") {
      q = q.gte(
        "checked_in_at",
        new Date(now.getFullYear(), now.getMonth(), 1).toISOString()
      );
    }

    if (filter === "3months") {
      q = q.gte(
        "checked_in_at",
        new Date(now.getFullYear(), now.getMonth() - 3, 1).toISOString()
      );
    }

    if (filter === "6months") {
      q = q.gte(
        "checked_in_at",
        new Date(now.getFullYear(), now.getMonth() - 6, 1).toISOString()
      );
    }

    const { data, error } = await q;

    if (error) throw error;

    const rows = data || [];
    const list = byId("visitList");
    const summaryStrong = document.querySelectorAll(".summary strong");

    if (summaryStrong.length) {
      summaryStrong[0].textContent = String(
        rows.filter(v =>
          new Date(v.checked_in_at).getMonth() === now.getMonth() &&
          new Date(v.checked_in_at).getFullYear() === now.getFullYear()
        ).length
      );
    }

    if (list) {
      list.innerHTML = "";

      rows.forEach(v => {
        const b = v.branches || {};
        const item = document.createElement("article");

        item.style.cssText =
          "padding:13px;margin:9px 0;border:1px solid #e0e8f2;border-radius:13px";

        item.innerHTML = `<b>${escapeHTML(b.bank_name || "Bank branch")} — ${escapeHTML(b.branch_name || "")}</b><p>${new Date(v.checked_in_at).toLocaleString()}</p><small>${escapeHTML(v.verification_status)} · ${escapeHTML([b.address, b.city, b.state].filter(Boolean).join(", "))}</small>`;

        list.appendChild(item);
      });

      if (byId("count")) {
        byId("count").textContent = String(rows.length);
      }

      if (byId("empty")) {
        byId("empty").style.display = rows.length ? "none" : "block";
      }
    }

    status(`${rows.length} saved visit(s) retrieved from Supabase.`);

    document.querySelectorAll("[data-bankq-history-filter]").forEach(btn =>
      btn.onclick = () =>
        refreshHistory(btn.dataset.bankqHistoryFilter)
    );
  };

  /* PROFILE */
  const refreshProfile = async () => {
    const client = requireClient();
    const user = await requireUser();

    const { data, error } = await client
      .from("profiles")
      .select("full_name")
      .eq("id", user.id)
      .maybeSingle();

    if (error) throw error;

    const profile = data || {};

    const name = (
      profile.full_name ||
      user.user_metadata?.full_name ||
      ""
    ).trim() || "BankQ Customer";

    const email = user.email || "Email not available";

    const initials = name.split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map(part => part[0].toUpperCase())
      .join("") || "BQ";

    if (byId("profileName")) {
      byId("profileName").textContent = name;
    }

    if (byId("profileEmail")) {
      byId("profileEmail").textContent = email;
    }

    if (byId("profileInitials")) {
      byId("profileInitials").textContent = initials;
    }

    const edit = byId("editProfile");

    if (edit) {
      edit.onclick = async () => {
        const nextName = prompt("Your full name", name);
        if (nextName === null) return;

        const cleanName = nextName.trim();

        if (!cleanName) {
          status("Please enter your name.", true);
          return;
        }

        edit.disabled = true;
        edit.textContent = "Saving…";

        try {
          const { error: updateError } = await client
            .from("profiles")
            .update({ full_name: cleanName })
            .eq("id", user.id);

          if (updateError) throw updateError;

          const { error: authError } = await client.auth.updateUser({
            data: { full_name: cleanName }
          });

          if (authError) {
            console.warn(
              "BankQ: profile name saved, but Auth metadata could not be refreshed.",
              authError
            );
          }

          if (byId("profileName")) {
            byId("profileName").textContent = cleanName;
          }

          if (byId("profileInitials")) {
            byId("profileInitials").textContent =
              cleanName.split(/\s+/)
                .filter(Boolean)
                .slice(0, 2)
                .map(part => part[0].toUpperCase())
                .join("") || "BQ";
          }

          status("Your profile name has been saved.");

        } catch (e) {
          status(e.message || "Unable to save your profile.", true);

        } finally {
          edit.disabled = false;
          edit.textContent = "Edit";
        }
      };
    }

    status("Your BankQ profile is connected to your signed-in account.");
  };

  /* NAVIGATION AND MENU */
  document.addEventListener("DOMContentLoaded", () => {
    authUI();

    const client = db();

    const destinations = {
      home: "bankq_home_dashboard.html",
      branches: "bankq_find_a_branch.html",
      checkin: "bankq_qr_checkin.html",
      feedback: "bankq_queue_feedback.html",
      rewards: "bankq_rewards_wallet.html",
      history: "bankq_visit_history.html",
      profile: "bankq_profile_settings.html",
      signin: "bankq_sign_in.html",
      signup: "bankq_create_account.html",
      welcome: "bankq_welcome_screen.html"
    };

    const go = key => {
      if (destinations[key]) {
        location.href = destinations[key];
      }
    };

    const tabMap = {
      Home: "home",
      Branches: "branches",
      "Find Branches": "branches",
      "Check-in": "checkin",
      Rewards: "rewards",
      History: "history",
      Profile: "profile"
    };

    if (
      !["welcome", "signin", "signup"].includes(page) &&
      !document.getElementById("bankq-menu-toggle")
    ) {
      const menuStyle = document.createElement("style");
      menuStyle.id = "bankq-menu-style";

      menuStyle.textContent = `
        #bankq-menu-toggle{position:fixed;top:max(14px,env(safe-area-inset-top));right:16px;z-index:10020;width:46px;height:46px;border:1px solid #dbe6f4;border-radius:14px;background:#fff;color:#092653;box-shadow:0 5px 18px #0b2c5014;display:grid;place-items:center;font-size:25px;cursor:pointer}
        #bankq-menu-backdrop{position:fixed;inset:0;background:#071b38a6;z-index:10021;opacity:0;visibility:hidden;transition:opacity .2s,visibility .2s}
        #bankq-menu-backdrop.open{opacity:1;visibility:visible}
        #bankq-menu-panel{position:absolute;right:0;top:0;height:100%;height:100dvh;width:min(84vw,340px);background:#fff;padding:calc(22px + env(safe-area-inset-top)) 20px 24px;box-shadow:-12px 0 40px #001a3b25;transform:translateX(102%);transition:transform .22s;overflow-y:auto}
        #bankq-menu-backdrop.open #bankq-menu-panel{transform:translateX(0)}
        .bankq-menu-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:22px;color:#092653;font-weight:800;font-size:20px}
        #bankq-menu-close{border:0;background:#edf4ff;border-radius:10px;width:38px;height:38px;font-size:22px;color:#092653;cursor:pointer}
        .bankq-menu-link{display:flex;align-items:center;gap:13px;width:100%;padding:15px 12px;margin:5px 0;border:0;border-radius:12px;background:#fff;color:#18365f;text-align:left;font:600 15px system-ui;cursor:pointer}
        .bankq-menu-link:hover,.bankq-menu-link:focus{background:#edf5ff;color:#075fe5;outline:none}
        .bankq-menu-icon{width:30px;height:30px;border-radius:9px;background:#eaf2ff;color:#0861e8;display:grid;place-items:center;font-size:17px;flex-shrink:0}
        @media(min-width:600px){#bankq-menu-toggle{top:26px;right:calc(50% - 220px)}}`;

      document.head.appendChild(menuStyle);

      const toggle = document.createElement("button");
      toggle.id = "bankq-menu-toggle";
      toggle.type = "button";
      toggle.setAttribute("aria-label", "Open menu");
      toggle.setAttribute("aria-expanded", "false");
      toggle.innerHTML = "&#9776;";

      document.body.appendChild(toggle);

      const backdrop = document.createElement("div");
      backdrop.id = "bankq-menu-backdrop";
      backdrop.setAttribute("aria-hidden", "true");

      backdrop.innerHTML = `<aside id="bankq-menu-panel" role="dialog" aria-modal="true" aria-label="BankQ menu">
        <div class="bankq-menu-head">
          <span>BankQ Menu</span>
          <button id="bankq-menu-close" type="button" aria-label="Close menu">×</button>
        </div>
        <nav aria-label="All BankQ pages">
          <button class="bankq-menu-link" data-bankq-menu-go="home"><span class="bankq-menu-icon">⌂</span>Home Dashboard</button>
          <button class="bankq-menu-link" data-bankq-menu-go="branches"><span class="bankq-menu-icon">▥</span>Find a Branch</button>
          <button class="bankq-menu-link" data-bankq-menu-go="checkin"><span class="bankq-menu-icon">▣</span>QR Check-in</button>
          <button class="bankq-menu-link" data-bankq-menu-go="feedback"><span class="bankq-menu-icon">☷</span>Queue Feedback</button>
          <button class="bankq-menu-link" data-bankq-menu-go="rewards"><span class="bankq-menu-icon">♙</span>Rewards Wallet</button>
          <button class="bankq-menu-link" data-bankq-menu-go="history"><span class="bankq-menu-icon">▤</span>Visit History</button>
          <button class="bankq-menu-link" data-bankq-menu-go="profile"><span class="bankq-menu-icon">●</span>Profile & Settings</button>
          <button class="bankq-menu-link" data-bankq-menu-signout><span class="bankq-menu-icon">↪</span>Sign Out</button>
        </nav>
      </aside>`;

      document.body.appendChild(backdrop);

      const closeMenu = () => {
        backdrop.classList.remove("open");
        backdrop.setAttribute("aria-hidden", "true");
        toggle.setAttribute("aria-expanded", "false");
        toggle.setAttribute("aria-label", "Open menu");
      };

      const openMenu = () => {
        backdrop.classList.add("open");
        backdrop.setAttribute("aria-hidden", "false");
        toggle.setAttribute("aria-expanded", "true");
        toggle.setAttribute("aria-label", "Close menu");
      };

      toggle.addEventListener("click", () => {
        backdrop.classList.contains("open")
          ? closeMenu()
          : openMenu();
      });

      byId("bankq-menu-close")?.addEventListener("click", closeMenu);

      backdrop.addEventListener("click", e => {
        if (e.target === backdrop) closeMenu();
      });

      backdrop.querySelectorAll("[data-bankq-menu-go]").forEach(button =>
        button.addEventListener("click", () => {
          closeMenu();
          go(button.dataset.bankqMenuGo);
        })
      );

      backdrop.querySelector("[data-bankq-menu-signout]")
        ?.addEventListener("click", async () => {
          closeMenu();

          try {
            if (client) await client.auth.signOut();
          } finally {
            go("welcome");
          }
        });

      document.addEventListener("keydown", e => {
        if (e.key === "Escape") closeMenu();
      });
    }

    document.addEventListener("click", event => {
      const target = event.target.closest("button,a,[role=button]");
      if (!target) return;

      if (target.closest("#bankq-auth-form")) return;

      const tab = target.getAttribute("data-tab");

      const label = (target.innerText || target.textContent || "")
        .trim()
        .replace(/\s+/g, " ");

      const lower = label.toLowerCase();

      if (tab && tabMap[tab]) {
        event.preventDefault();
        event.stopImmediatePropagation();
        go(tabMap[tab]);
        return;
      }

      if (
        target.id === "start" ||
        lower.includes("get started") ||
        lower.includes("create account") ||
        lower.includes("sign up")
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
        go("signup");
        return;
      }

      if (
        target.id === "login" ||
        lower.includes("already have an account") ||
        lower.includes("sign in")
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
        go("signin");
        return;
      }

      if (
        target.id === "checkin" ||
        lower.includes("check in with branch qr") ||
        lower.includes("check-in now")
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
        go("checkin");
        return;
      }

      if (
        target.id === "history" ||
        target.id === "seeall" ||
        lower.includes("visit history") ||
        lower.includes("points history")
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
        go("history");
        return;
      }

      if (
        lower.includes("learn more") &&
        (target.id === "learn" || target.closest(".reward"))
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
        go("rewards");
        return;
      }

      if (lower.includes("find branch")) {
        event.preventDefault();
        event.stopImmediatePropagation();
        go("branches");
        return;
      }

      if (lower.includes("log out") || target.id === "logout") {
        event.preventDefault();
        event.stopImmediatePropagation();
        client?.auth.signOut().then(() => go("welcome"));
        return;
      }
    }, true);

    if (page === "welcome") {
      if (client) {
        client.auth.getSession().then(({ data }) => {
          if (data.session) go("home");
        }).catch(() => {});
      }

      return;
    }

    if (page === "signin" || page === "signup") return;

    if (page === "branches") {
      start();
      return;
    }

    if (client) {
      client.auth.getSession().then(({ data }) => {
        if (!data.session) {
          go("signin");
          return;
        }

        start();
      }).catch(() => go("signin"));
    } else {
      status(
        "BankQ is not connected to Supabase. Check the project configuration.",
        true
      );
    }

    if (page === "history") {
      const labels = [
        ["All", "all"],
        ["This Month", "month"],
        ["Last 3 Months", "3months"],
        ["Last 6 Months", "6months"]
      ];

      document.querySelectorAll("button").forEach(btn => {
        const match = labels.find(
          x => x[0] === btn.textContent.trim()
        );

        if (match) {
          btn.dataset.bankqHistoryFilter = match[1];
          btn.onclick = () => refreshHistory(match[1]);
        }
      });
    }

    if (page === "profile" && byId("logout")) {
      byId("logout").onclick = async () => {
        await client?.auth.signOut();
        go("welcome");
      };
    }

    if (page === "home" && byId("branchSelect")) {
      byId("branchSelect").onclick = () => go("branches");
    }
  });
})();
