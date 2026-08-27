const API_URL = window.MOVIE_PICKER_CONFIG?.API_URL;
const views = [...document.querySelectorAll("main > section")];
const state = { session: null, participant: null, movies: [], index: 0 };

const show = (id) => views.forEach((view) => view.classList.toggle("hidden", view.id !== id));
const escapeHtml = (s = "") => String(s).replace(/[&<>'"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;",'"':"&quot;"}[c]));
const toast = (message) => { const el=document.querySelector("#toast"); el.textContent=message; el.classList.add("show"); setTimeout(()=>el.classList.remove("show"),1800); };

async function api(action, payload = {}) {
  if (!API_URL || API_URL.includes("PASTE_")) throw new Error("Add your Apps Script web app URL to config.js first.");
  const response = await fetch(API_URL, { method:"POST", headers:{"Content-Type":"text/plain;charset=utf-8"}, body:JSON.stringify({action,...payload}) });
  const data = await response.json();
  if (!data.ok) throw new Error(data.error || "API request failed");
  return data;
}

function fail(error) { console.error(error); document.querySelector("#error-message").textContent=error.message; show("error-view"); }

document.querySelector("#create-form").addEventListener("submit", async (event) => {
  event.preventDefault(); const button=event.submitter; button.disabled=true;
  try { const data=await api("createSession",{people:Number(document.querySelector("#people-count").value),origin:location.origin+location.pathname}); renderHost(data); }
  catch(error){ fail(error); } finally { button.disabled=false; }
});

function renderHost(data) {
  state.session=data.session; history.replaceState({},"",`?host=${data.hostToken}`);
  document.querySelector("#invite-links").innerHTML=data.links.map((link,i)=>`<div class="invite"><strong>Person ${i+1}</strong><code>${escapeHtml(link)}</code><button data-copy="${escapeHtml(link)}">Copy</button></div>`).join("");
  document.querySelector("#host-status").textContent="Waiting for ratings…"; show("host-view");
  document.querySelectorAll("[data-copy]").forEach(b=>b.onclick=()=>navigator.clipboard.writeText(b.dataset.copy).then(()=>toast("Link copied")));
  document.querySelector("#copy-all").onclick=()=>navigator.clipboard.writeText(data.links.join("\n")).then(()=>toast("All links copied"));
  pollHost(data.hostToken);
}

async function pollHost(hostToken) {
  try {
    const data=await api("getStatus",{hostToken});
    document.querySelector("#host-status").textContent=`${data.completed} of ${data.people} people finished`;
    if(data.result){ document.querySelector("#host-result").innerHTML=`<div class="result-card"><img src="${escapeHtml(data.result.thumbnail)}" alt=""><div><p class="eyebrow">Everyone’s pick</p><h2>${escapeHtml(data.result.name)} (${escapeHtml(data.result.year)})</h2><span>IMDb ${escapeHtml(data.result.imdbRating)}</span></div></div>`; return; }
    if(data.complete){ document.querySelector("#host-result").innerHTML='<div class="status-card">There was no unanimous match in this pool. Try another room or agree on the most popular choice.</div>'; return; }
    setTimeout(()=>pollHost(hostToken),5000);
  } catch(error){ document.querySelector("#host-status").textContent=`Could not refresh: ${error.message}`; setTimeout(()=>pollHost(hostToken),10000); }
}

async function loadParticipant(token) {
  const data=await api("getPool",{participantToken:token}); state.participant=token; state.movies=data.movies; state.index=data.voted;
  document.querySelector("#voter-label").textContent=`Person ${data.person}`;
  if(state.index>=state.movies.length) return show("done-view");
  show("vote-view"); renderMovie();
}

function renderMovie() {
  const m=state.movies[state.index], total=state.movies.length;
  document.querySelector("#progress-label").textContent=`${state.index+1} / ${total}`; document.querySelector("#progress-bar").style.width=`${state.index/total*100}%`;
  document.querySelector("#movie-card").innerHTML=`<img src="${escapeHtml(m.thumbnail)}" alt="Poster for ${escapeHtml(m.name)}"><div><p class="meta">IMDb ${escapeHtml(m.imdbRating)} · ${escapeHtml(m.year)}</p><h1>${escapeHtml(m.name)}</h1><p class="genres">${escapeHtml(m.genres)}</p></div>`;
}

const choices=[
  ["unseen_yes","Haven’t seen · would watch"],["unseen_no","Haven’t seen · wouldn’t watch"],
  ["seen_yes","Have seen · would rewatch"],["seen_no","Have seen · wouldn’t rewatch"]
];
document.querySelector("#vote-options").innerHTML=choices.map(([value,label])=>`<button data-vote="${value}">${label}</button>`).join("");
document.querySelectorAll("[data-vote]").forEach(button=>button.onclick=async()=>{
  const buttons=document.querySelectorAll("[data-vote]"); buttons.forEach(b=>b.disabled=true);
  try { await api("vote",{participantToken:state.participant,movieId:state.movies[state.index].id,choice:button.dataset.vote}); state.index++; if(state.index>=state.movies.length) show("done-view"); else renderMovie(); }
  catch(error){ toast(error.message); } finally { buttons.forEach(b=>b.disabled=false); }
});

(async function init(){
  try { const q=new URLSearchParams(location.search); if(q.has("p")) await loadParticipant(q.get("p")); else if(q.has("host")){ const data=await api("resumeHost",{hostToken:q.get("host"),origin:location.origin+location.pathname}); renderHost(data); } else show("home-view"); }
  catch(error){ fail(error); }
})();
