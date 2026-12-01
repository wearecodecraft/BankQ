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
    if (t.includes("sign in")) return "signin";
    if (t.includes("create account")) return "signup";
    if (t.includes("sign in")) return "signin";
    if (t.includes("create account")) return "signup";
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
  const status = (message, isError=false) => {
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
  const escapeHTML = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const requireClient = () => {
    if (!db()) throw new Error("Supabase is not configured. Add your public anon/publishable key to supabase-config.js.");
    return db();
  };
  const requireUser = async () => {
    const client = requireClient();
    const {data:{user}} = await client.auth.getUser();
    if (!user) throw new Error("Please sign in to use BankQ data features.");
    state.user = user;
    return user;
  };
  const authUI = () => {
    const client = db();
    if (!client) { status("BankQ cannot connect to Supabase. Check the public project key in supabase-config.js.", true); return; }
    if (page !== "signin" && page !== "signup") return;
    const form = byId("bankq-auth-form");
    if (!form) return;
    const message = byId("bankq-auth-message");
    const say = text => { if (message) message.textContent = text; };
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const email = byId("bankq-auth-email")?.value.trim();
      const password = byId("bankq-auth-password")?.value || "";
      const name = byId("bankq-auth-name")?.value.trim() || "";
      const submit = form.querySelector('[type="submit"]');
      if (submit) { submit.disabled = true; submit.textContent = page === "signup" ? "Creating account…" : "Signing in…"; }
      try {
        if (!email || !password) throw new Error("Enter your email and password.");
        if (page === "signup") {
          if (!name) throw new Error("Enter your full name.");
          if (password.length < 8) throw new Error("Use a password with at least 8 characters.");
          const { data, error } = await client.auth.signUp({
            email, password,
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
          const { error } = await client.auth.signInWithPassword({ email, password });
          if (error) throw error;
          say("Signed in. Opening your BankQ dashboard…");
          location.replace("bankq_home_dashboard.html");
        }
      } catch (error) {
        say(error.message || "Unable to complete this action. Please try again.");
      } finally {
        if (submit) { submit.disabled = false; submit.textContent = page === "signup" ? "Create Account" : "Sign In"; }
      }
    });
  };

  const loadBranches = async () => {
    const client = requireClient();
    const {data,error} = await client.from("branches").select("id,bank_name,branch_name,address,city,state,is_active").eq("is_active",true).order("bank_name").limit(100);
    if (error) throw error;
    return data || [];
  };
  const selectedBranchId = () => localStorage.getItem("bankq_selected_branch_id");
  const setSelectedBranch = branch => {
    state.branch = branch;
    if (branch?.id) localStorage.setItem("bankq_selected_branch_id", branch.id);
  };
  const pickBranch = async () => {
    const branches = await loadBranches();
    if (!branches.length) throw new Error("No participating branches are available yet. Add branch records in Supabase.");
    const current = selectedBranchId();
    const branch = branches.find(b=>b.id===current) || branches[0];
    setSelectedBranch(branch);
    return branch;
  };
  const refreshBranchesPage = async () => {
    const branches = await loadBranches();
    const list = byId("branches");
    if (!list) return;
    list.innerHTML = "";
    branches.forEach(b => {
      const card = document.createElement("article");
      card.style.cssText = "padding:14px;margin:10px 0;border:1px solid #e0e8f2;border-radius:14px;background:white";
      card.innerHTML = `<b>${escapeHTML(b.bank_name)} — ${escapeHTML(b.branch_name)}</b><p style="margin:5px 0;color:#63748a">${escapeHTML([b.address,b.city,b.state].filter(Boolean).join(", "))}</p><button type="button" style="padding:8px 12px;border:0;border-radius:8px;background:#155eef;color:white">Select branch</button>`;
      card.querySelector("button").onclick = () => { setSelectedBranch(b); location.href="bankq_home_dashboard.html"; };
      list.appendChild(card);
    });
    status(`${branches.length} participating branch(es) loaded from Supabase.`);
  };
  const loadQueueSummary = async branchId => {
    const client = requireClient();
    const since = new Date(Date.now()-60*60*1000).toISOString();
    const {data,error} = await client.from("queue_reports").select("crowd_level,created_at").eq("branch_id",branchId).gte("created_at",since).order("created_at",{ascending:false}).limit(30);
    if (error) throw error;
    const reports=data||[];
    const level = reports.length && reports[0].crowd_level ? reports[0].crowd_level.replace("_"," ") : "No recent reports";
    return {count:reports.length,level,updated:reports[0]?.created_at};
  };
  const start = async () => {
    try {
      const user = await requireUser();
      authUI();
      byId("bankq-signout") && (byId("bankq-signout").style.display="inline-block");
      await ensureProfile(user);
      if (page==="branches") await refreshBranchesPage();
      if (page==="home") await refreshHome();
      if (page==="checkin") await refreshCheckin();
      if (page==="feedback") await setupFeedback();
      if (page==="rewards") await refreshRewards();
      if (page==="history") await refreshHistory("all");
      if (page==="profile") await refreshProfile();
    } catch(e) {
      status(e.message || "Unable to load BankQ data.", true);
    }
  };
  const ensureProfile = async user => {
    const client=requireClient();
    const {error}=await client.from("profiles").upsert({id:user.id,full_name:user.user_metadata?.full_name||null},{onConflict:"id",ignoreDuplicates:true});
    if (error) throw error;
  };
  const refreshHome = async () => {
    const branch=await pickBranch();
    if (byId("branchName")) byId("branchName").textContent=`${branch.bank_name} — ${branch.branch_name}`;
    const summary=await loadQueueSummary(branch.id);
    const target=document.querySelector("#branchName")?.closest("section,article,div");
    status(`Live reports for ${branch.branch_name}: ${summary.level} (${summary.count} report(s) in the last hour).`);
    const button=byId("checkin");
    if(button) button.onclick=()=>location.href="bankq_qr_checkin.html";
  };
  const refreshCheckin = async () => {
    const branch=await pickBranch();
    status(`Selected branch: ${branch.bank_name} — ${branch.branch_name}. Scan or enter the current QR token displayed inside the branch to verify your visit.`);
    const old=byId("refresh");
    if(old) old.onclick=()=>status("A secure, rotating QR token must be issued by the participating branch's approved display. Use the token field below to verify.");
    let form=byId("bankq-qr-verify");
    if(!form){
      form=document.createElement("form"); form.id="bankq-qr-verify";
      form.style.cssText="margin:14px 0;padding:14px;border:1px solid #dbe5f3;border-radius:14px";
      form.innerHTML=`<label>Branch QR token<input id="bankq-qr-token" required autocomplete="off" style="display:block;width:100%;box-sizing:border-box;padding:12px;border:1px solid #ccd7e6;border-radius:9px;margin:8px 0" placeholder="Enter or paste token from branch QR"></label><button style="padding:10px 14px;border:0;border-radius:9px;background:#155eef;color:white">Verify check-in</button>`;
      (document.querySelector("main")||document.body).appendChild(form);
    }
    form.onsubmit=async e=>{
      e.preventDefault();
      try{
        const client=requireClient(); await requireUser();
        const token=byId("bankq-qr-token").value.trim();
        const {data,error}=await client.functions.invoke("verify-branch-qr",{body:{token}});
        if(error) throw error;
        status(data?.message||"Check-in verified and saved.");
      }catch(err){status(err.message||"QR verification failed.",true);}
    };
  };
  const setupFeedback = async () => {
    const branch=await pickBranch();
    // Called by the existing five-step questionnaire when the user presses Submit.
    window.bankqSaveQueueReport = async payload => {
      const client=requireClient(), user=await requireUser();
      const rawCrowd=String(payload.crowd_level||"").toLowerCase();
      const crowd=rawCrowd==="very high"?"very_high":rawCrowd.replace(/\s+/g,"_");
      const {error}=await client.from("queue_reports").insert({
        user_id:user.id, branch_id:branch.id,
        people_ahead:payload.people_ahead,
        crowd_level:crowd,
        service_speed:payload.service_speed||null,
        queue_moving:payload.queue_moving||null,
        comment:payload.comment||null
      });
      if(error) throw error;
      return true;
    };
    status(`Queue feedback is ready to save for ${branch.bank_name} — ${branch.branch_name}. Complete the existing questionnaire and submit.`);
  };
  const refreshRewards = async () => {
    const client=requireClient(), user=await requireUser();
    const {data,error}=await client.from("reward_transactions").select("points,reason,created_at").eq("user_id",user.id).order("created_at",{ascending:false}).limit(100);
    if(error) throw error;
    const rows=data||[];
    const {data:profile,error:profileError}=await client.from("profiles").select("reward_points").eq("id",user.id).maybeSingle();
    if(profileError) throw profileError;
    const total=(Number(profile?.reward_points)||0)+rows.reduce((sum,r)=>sum+r.points,0);
    const balanceEl=document.querySelector(".balance"); if(balanceEl) balanceEl.textContent=String(total);
    status(`Your saved rewards: ${total} points across ${rows.length} transaction(s).`);
    const host=document.createElement("div"); host.style.cssText="padding:12px;border:1px solid #e0e8f2;border-radius:12px;margin:12px 0";
    host.innerHTML=`<h3>Points history</h3>${rows.length?rows.map(r=>`<p>${escapeHTML(r.reason)} · <b>${r.points>0?"+":""}${r.points} pts</b><small style="display:block;color:#718096">${new Date(r.created_at).toLocaleString()}</small></p>`).join(""):"<p>No reward transactions yet.</p>"}`;
    (document.querySelector("main")||document.body).appendChild(host);
  };
  const refreshHistory = async filter => {
    const client=requireClient(), user=await requireUser();
    let q=client.from("checkins").select("id,branch_id,checked_in_at,verification_status,branches(bank_name,branch_name,address,city,state)").eq("user_id",user.id).order("checked_in_at",{ascending:false}).limit(100);
    const now=new Date();
    if(filter==="month") q=q.gte("checked_in_at",new Date(now.getFullYear(),now.getMonth(),1).toISOString());
    if(filter==="3months") q=q.gte("checked_in_at",new Date(now.getFullYear(),now.getMonth()-3,1).toISOString());
    if(filter==="6months") q=q.gte("checked_in_at",new Date(now.getFullYear(),now.getMonth()-6,1).toISOString());
    const {data,error}=await q; if(error) throw error;
    const rows=data||[], list=byId("visitList");
    const summaryStrong=document.querySelectorAll(".summary strong"); if(summaryStrong.length){summaryStrong[0].textContent=String(rows.filter(v=>new Date(v.checked_in_at).getMonth()===now.getMonth() && new Date(v.checked_in_at).getFullYear()===now.getFullYear()).length);}
    if(list){
      list.innerHTML="";
      rows.forEach(v=>{
        const b=v.branches||{};
        const item=document.createElement("article");
        item.style.cssText="padding:13px;margin:9px 0;border:1px solid #e0e8f2;border-radius:13px";
        item.innerHTML=`<b>${escapeHTML(b.bank_name||"Bank branch")} — ${escapeHTML(b.branch_name||"")}</b><p>${new Date(v.checked_in_at).toLocaleString()}</p><small>${escapeHTML(v.verification_status)} · ${escapeHTML([b.address,b.city,b.state].filter(Boolean).join(", "))}</small>`;
        list.appendChild(item);
      });
      if(byId("count")) byId("count").textContent=String(rows.length);
      if(byId("empty")) byId("empty").style.display=rows.length?"none":"block";
    }
    status(`${rows.length} saved visit(s) retrieved from Supabase.`);
    document.querySelectorAll("[data-bankq-history-filter]").forEach(btn=>btn.onclick=()=>refreshHistory(btn.dataset.bankqHistoryFilter));
  };
  const refreshProfile = async () => {
    const client=requireClient(), user=await requireUser();
    const {data,error}=await client.from("profiles").select("full_name,phone").eq("id",user.id).maybeSingle();
    if(error) throw error;
    const profile=data||{};
    const edit=byId("editProfile");
    if(edit) edit.onclick=async()=>{
      const name=prompt("Your full name",profile.full_name||""); if(name===null)return;
      const phone=prompt("Phone number",profile.phone||""); if(phone===null)return;
      const {error}=await client.from("profiles").update({full_name:name.trim(),phone:phone.trim()}).eq("id",user.id);
      if(error) status(error.message,true); else status("Profile saved to Supabase.");
    };
    status(`Profile loaded for ${user.email}. Your name and phone can be saved using Edit.`);
  };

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
    const go = key => { if (destinations[key]) location.href = destinations[key]; };
    const tabMap = {Home:"home",Branches:"branches","Find Branches":"branches","Check-in":"checkin",Rewards:"rewards",History:"history",Profile:"profile"};

    // Intercept prototype navigation before legacy demo click handlers run.
    document.addEventListener("click", event => {
      const target = event.target.closest("button,a,[role=button]");
      if (!target) return;
      // Auth forms must be allowed to submit to authUI(); do not treat their
      // submit buttons as navigation links (previously this swallowed login/signup).
      if (target.closest("#bankq-auth-form")) return;
      const tab = target.getAttribute("data-tab");
      const label = (target.innerText || target.textContent || "").trim().replace(/\s+/g," ");
      const lower = label.toLowerCase();
      if (tab && tabMap[tab]) { event.preventDefault(); event.stopImmediatePropagation(); go(tabMap[tab]); return; }
      if (target.id === "start" || lower.includes("get started") || lower.includes("create account") || lower.includes("sign up")) {
        event.preventDefault(); event.stopImmediatePropagation(); go("signup"); return;
      }
      if (target.id === "login" || lower.includes("already have an account") || lower.includes("sign in")) {
        event.preventDefault(); event.stopImmediatePropagation(); go("signin"); return;
      }
      if (target.id === "checkin" || lower.includes("check in with branch qr") || lower.includes("check-in now")) {
        event.preventDefault(); event.stopImmediatePropagation(); go("checkin"); return;
      }
      if (target.id === "history" || target.id === "seeall" || lower.includes("visit history") || lower.includes("points history")) {
        event.preventDefault(); event.stopImmediatePropagation(); go("history"); return;
      }
      if (lower.includes("learn more") && (target.id === "learn" || target.closest(".reward"))) {
        event.preventDefault(); event.stopImmediatePropagation(); go("rewards"); return;
      }
      if (lower.includes("find branch")) { event.preventDefault(); event.stopImmediatePropagation(); go("branches"); return; }
      if (lower.includes("log out") || target.id === "logout") {
        event.preventDefault(); event.stopImmediatePropagation();
        client?.auth.signOut().then(()=>go("welcome")); return;
      }
    }, true);

    if (page === "welcome") {
      if (client) client.auth.getSession().then(({data})=>{ if(data.session) go("home"); }).catch(()=>{});
      return;
    }
    if (page === "signin" || page === "signup") return;

    // Require an account for personal data pages; return to sign-in if no session.
    if (client) client.auth.getSession().then(({data})=>{
      if (!data.session) { go("signin"); return; }
      start();
    }).catch(()=>go("signin"));
    else status("BankQ is not connected to Supabase. Check the project configuration.",true);

    if (page === "history") {
      const labels=[["All","all"],["This Month","month"],["Last 3 Months","3months"],["Last 6 Months","6months"]];
      document.querySelectorAll("button").forEach(btn=>{
        const match=labels.find(x=>x[0]===btn.textContent.trim());
        if(match){btn.dataset.bankqHistoryFilter=match[1];btn.onclick=()=>refreshHistory(match[1]);}
      });
    }
    if (page === "profile" && byId("logout")) byId("logout").onclick=async()=>{await client?.auth.signOut();go("welcome");};
    if (page === "home" && byId("branchSelect")) byId("branchSelect").onclick=()=>go("branches");
  });
})();
