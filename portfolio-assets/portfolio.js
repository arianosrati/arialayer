(async function renderPortfolio() {
  const en = document.documentElement.lang.toLowerCase().startsWith("en");
  const section = document.querySelector("[data-aria-projects]");
  const photos = document.querySelectorAll("img[data-aria-portrait]");
  async function renderPortrait() {
    if (!photos.length) return;
    const r = await fetch("/api/portrait", {method:"HEAD", cache:"no-store"});
    if (r.status !== 200) return;
    for (const img of photos) {
      img.closest("picture")?.querySelectorAll("source").forEach(s => s.removeAttribute("srcset"));
      img.removeAttribute("srcset"); img.src = "/api/portrait";
    }
  }
  async function renderProjects() {
    if (!section) return;
    const r = await fetch("/api/projects", {cache:"no-store"});
    if (!r.ok) return;
    const items = await r.json();
    const content = document.createDocumentFragment();
    for (const p of items) {
      const card = document.createElement("article"); card.className = "portfolio-card";
      const title = document.createElement("h3");
      const body = document.createElement("p");
      title.textContent = en && p.title_en || p.title_fa;
      body.textContent = en && p.body_en || p.body_fa;
      title.lang = en && p.title_en ? "en" : "fa"; body.lang = en && p.body_en ? "en" : "fa";
      title.dir = body.dir = "auto"; body.className = "portfolio-description";
      if (p.cover) {
        const image = document.createElement("img"); image.alt=""; image.loading="lazy";
        image.src="/api/projects/"+p.id+"/cover"; card.append(image);
      }
      card.append(title,body);
      if (p.stack) {const tech=document.createElement("p"); tech.dir="auto"; tech.textContent=p.stack; card.append(tech);}
      function link(url, label) {const a=document.createElement("a"); a.href=url; a.textContent=label; card.append(a,document.createTextNode(" "));}
      if (p.repo) link(p.repo,en?"Source code":"کد منبع");
      if (p.archive) link("/api/projects/"+p.id+"/archive", en?"Download ZIP":"دانلود فایل پروژه");
      content.append(card);
    }
    section.replaceChildren(content);
    section.hidden = !items.length;
    document.querySelectorAll("[data-aria-empty]").forEach(node => node.hidden = items.length > 0);
  }
  await Promise.allSettled([renderPortrait(),renderProjects()]);
})();

