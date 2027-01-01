const $ = id => document.getElementById(id);
const fields = ["q","level","category","country","age","mode","sort","source","company","recent"];
const fold = s => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu,"");
const size = 30;
let query = new URLSearchParams(location.search);
// Older bookmarks can request both filters. Keep the application history visible.
if (query.get("applied") && query.has("hideApplied")) {
  query.delete("hideApplied");
  if (location.protocol !== "file:") {
    history.replaceState(null,"",location.pathname + "?" + query + location.hash);
  }
}
let saved = new Set();
let applied = new Set();
let applications = {};
let jobs = [];
let today;
try {
  saved = new Set(JSON.parse(localStorage.getItem("offerlake-saved") || "[]"));
  applied = new Set(JSON.parse(localStorage.getItem("offerlake-applied") || "[]"));
  applications = JSON.parse(localStorage.getItem("offerlake-history") || "{}");
  document.documentElement.classList.toggle("dark",localStorage.getItem("theme") === "dark");
} catch { /* Browsers may disable local storage. */ }

$("toggle").onclick = () => {
  const dark = document.documentElement.classList.toggle("dark");
  try { localStorage.setItem("theme",dark ? "dark" : "light"); } catch {}
};
function update(key,value) {
  if (value) query.set(key,value);
  else query.delete(key);
  if (key !== "page") query.delete("page");
  if (location.protocol !== "file:") {
    history.replaceState(null,"",location.pathname + (query.size ? "?" + query : ""));
  }
  render();
}
function toggle(key,value) {
  update(key,query.get(key) === value ? "" : value);
}
for (const key of ["saved","applied"]) {
  $(key).onclick = () => {
    const active = query.get(key);
    query = new URLSearchParams();
    update(key,active ? "" : "1");
    $("bar").scrollIntoView({block:"center"});
  };
}
const advanced = open => {
  $("advanced").hidden = !open;
  $("more").setAttribute("aria-expanded",open);
  $("more").textContent = open ? "Fewer filters −" : "More filters +";
};
$("more").onclick = () => advanced($("advanced").hidden);
$("hideApplied").onchange = e => update("hideApplied",e.target.checked ? "1" : "");
$("share").hidden = location.protocol==="file:";
$("share").onclick = async () => {
  const url = new URL(location.href);
  for (const key of ["saved","applied","hideApplied","page"]) url.searchParams.delete(key);
  try {
    await navigator.clipboard.writeText(url.href);
    $("notice").textContent = "Link copied. Private bookmarks and applied status are excluded.";
  } catch {
    window.prompt("Copy your search link",url.href);
  }
};
function remember(key,set,id,selector,el) {
  const pos = Array.from(document.querySelectorAll(selector)).indexOf(el);
  if (set.has(id)) set.delete(id); else set.add(id);
  render();
  try {
    localStorage.setItem("offerlake-"+key,JSON.stringify([...set]));
    if(key==="applied") localStorage.setItem("offerlake-history",JSON.stringify(applications));
  }
  catch { $("notice").textContent = "Browser storage unavailable. Changes last until you reload."; }
  (document.querySelectorAll(selector)[pos] || $("count")).focus({preventScroll:true});
}
function csvCell(value) {
  let s = String(value ?? "");
  if (/^\s*[=+@-]/.test(s)) s = "'"+s;
  return '"'+s.replaceAll('"','""')+'"';
}
$("export").onclick = () => {
  const rows=[["Marked applied","Employer","Role","Location","URL"]];
  for(const id of applied){
    const row=applications[id] || jobs.find(j=>j.id===id);
    if(row) rows.push([row.marked,row.company,row.title,row.location,row.url]);
  }
  const csv=rows.map(row=>row.map(csvCell).join(",")).join("\r\n");
  const link=document.createElement("a");
  link.href=URL.createObjectURL(new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"}));
  link.download="offerlake-applications-"+today+".csv";
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),2000);
};
$("reset").onclick = () => {
  query = new URLSearchParams();
  update("q","");
};
document.querySelectorAll("[data-filter]").forEach(btn => {
  btn.onclick = () => toggle(btn.dataset.filter,btn.dataset.value);
});
for (const key of fields) {
  $(key).oninput = e => update(key,e.target.value);
}
const age = job => Math.max(0,(Date.parse(today)-Date.parse(job.added))/86400000);
const number = n => n.toLocaleString("en-US");

function render() {
  $("notice").textContent="";
  const get = k => query.get(k) || "";
  for (const key of fields) $(key).value = get(key);
  document.querySelectorAll("[data-filter]").forEach(btn => {
    btn.setAttribute("aria-pressed",get(btn.dataset.filter) === btn.dataset.value);
  });
  document.querySelectorAll(".filters select").forEach(s => s.classList.toggle("active",!!s.value));
  for (const [key,set] of [["saved",saved],["applied",applied]]) {
    $(key+"Count").textContent=number(jobs.filter(j=>set.has(j.id)).length);
    $(key).setAttribute("aria-pressed",!!get(key));
  }
  $("hideApplied").disabled=!!get("applied");
  $("hideApplied").checked=!!get("hideApplied");
  $("tracker").hidden=!get("applied");
  $("export").disabled=!applied.size;
  const custom = ["company","source","recent","hideApplied"].filter(k=>get(k)).length;
  if ($("advanced").hidden) $("more").textContent=custom ? "More filters ("+custom+") +" : "More filters +";
  const company = fold(get("company"));
  const recent = Number(get("recent"));
  const within = (d,days) => d && Date.parse(d)>=Date.parse(today)-(days-1)*86400000;
  const soon = d => d && d>=today && (Date.parse(d)-Date.parse(today))<7*86400000;
  const words = fold(get("q")).split(/\s+/);
  const results = jobs.filter(j =>
    (!get("saved") || saved.has(j.id)) && (!get("pfe") || j.pfe) &&
    (!get("age") || age(j)<Number(get("age"))) &&
    (!get("applied") || applied.has(j.id)) && (!get("hideApplied") || !applied.has(j.id)) &&
    (!get("direct") || j.direct) && (!get("closing") || soon(j.deadline)) &&
    (!recent || within(j.last_seen,recent)) && (!company || fold(j.company).includes(company)) &&
    ["country","category","level","mode","source"].every(k => !get(k) || j[k]===get(k)) &&
    words.every(w => j.search.includes(w))
  );
  if (get("sort")==="deadline") results.sort((a,b)=>(a.deadline||"9999").localeCompare(b.deadline||"9999"));
  if (get("sort")==="company") results.sort((a,b)=>a.company.localeCompare(b.company));
  if (get("sort")==="direct") results.sort((a,b)=>Number(b.direct)-Number(a.direct));
  $("count").textContent = get("applied") ? "Applications · "+number(results.length)+" listed" :
    number(results.length) + (get("saved") ? " saved" : "") + (results.length===1?" role":" roles");
  const pages = Math.max(1,Math.ceil(results.length/size));
  const page = Math.max(1,Math.min(parseInt(get("page"),10)||1,pages));
  const list = $("jobs");
  list.replaceChildren();
  for (const row of results.slice((page-1)*size,page*size)) {
    const item = $("listing").content.cloneNode(true);
    const el = s => item.querySelector(s);
    const initial = el(".initial");
    initial.textContent = Array.from(row.company)[0].toUpperCase();
    el("strong").textContent = row.company;
    el(".when").textContent = (row.direct ? "Employer · " : "")+row.source;
    const dates = ["Found "+row.added];
    if (row.posted && row.posted!==row.added) dates.unshift("Posted "+row.posted);
    if (row.last_seen && row.last_seen!==row.added) dates.push("Last seen "+row.last_seen);
    if (row.missing_since) dates.push("Availability uncertain");
    el(".facts span").textContent = dates.join("  ·  ");
    el("h3 a").textContent = row.title;
    for(const a of item.querySelectorAll("a")) a.href=row.url;
    const report = new URLSearchParams({
      title: "Listing correction · "+row.company.slice(0,65),
      body: "Role: "+row.title+"\nSource: "+row.url+"\nListing ID: "+row.id+"\n\nWhat needs fixing? (closed role, category, location, duplicate or suspicious link)\n\nPlease leave out personal information."
    });
    el(".report").href="https://github.com/offerlake/offerlake/issues/new?"+report;
    const track = el(".track");
    track.textContent = applied.has(row.id) ? "✓ Applied" : "Mark applied";
    track.setAttribute("aria-pressed",applied.has(row.id));
    track.setAttribute("aria-label",track.textContent+" · "+row.title);
    track.onclick=()=>{
      if(applied.has(row.id)) delete applications[row.id];
      else applications[row.id]={marked:today,company:row.company,title:row.title,location:row.location,url:row.url};
      remember("applied",applied,row.id,".track",track);
    };
    el(".apply").setAttribute("aria-label","Apply for "+row.title+" at "+row.company);
    el(".location span").textContent = row.location;
    for(const tag of [row.pfe?"PFE · Internship":row.level,row.category,row.mode,row.salary,
                      row.deadline?"Closes "+row.deadline:""]) {
      if (!tag) continue;
      const span = document.createElement("span");
      span.textContent = tag;
      if (tag.includes(row.level)) span.className = "type";
      el(".tags").append(span);
    }
    const save = el(".save");
    save.setAttribute("aria-pressed", saved.has(row.id));
    save.setAttribute("aria-label",(saved.has(row.id)?"Unsave ":"Save ")+row.title);
    save.onclick=()=>remember("saved",saved,row.id,".save",save);
    list.append(item);
  }
  if (!results.length) {
    const p = document.createElement("p");
    p.className="empty";
    p.textContent=get("saved") && !saved.size ? "Use the bookmark on a role to save it on this device." : "No matches. Try a broader search or reset the filters.";
    list.append(p);
  }
  $("pages").replaceChildren();
  if (pages>1) {
    for(const [name,pos] of [["Previous",page-1],["Next",page+1]]) {
      const button=document.createElement("button");
      button.textContent=name;
      button.disabled=pos<1 || pos>pages;
      button.onclick=()=>{update("page",pos);$("bar").scrollIntoView({block:"center"});};
      $("pages").append(button);
      if (name==="Previous") $("pages").append("Page "+page+" of "+pages);
    }
  }
}
async function start(){
  const embedded = $("snapshot");
  const data = embedded ? JSON.parse(embedded.textContent) : await (await fetch("data/listings.json")).json();
  today = new Date().toISOString().slice(0,10);
  jobs = data.filter(j=>/^https?:\/\//i.test(j.url) && (!j.deadline || j.deadline>=today));
  const countries = new Set(jobs.map(j=>j.country).filter(c=>c&&c!=="Unspecified"));
  $("status").textContent = number(jobs.length)+" roles  ·  "+countries.size+" countries  ·  Last added "+(jobs[0]?.added||"pending");
  for(const job of jobs) job.search=fold([job.title,job.location,job.company,job.country,job.category,job.source,job.contract].join(" "));
  for(const k of ["level","category","country","mode","source"]){
    for(const v of [...new Set(jobs.map(j=>j[k]).filter(Boolean))].sort()) $(k).add(new Option(v,v));
  }
  if (["company","source","hideApplied","recent"].some(k=>query.get(k))) advanced(true);
  render();
}
start().catch(()=>{$("status").textContent="Unable to load listings. Please reload or browse on GitHub.";});
