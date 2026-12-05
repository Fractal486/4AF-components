export function mount(root, { records, width, height, rulerOffset, pins, center, centerX = 555, lift, rise }, interactive = true) {
  const document = root.ownerDocument;
  const controller = new AbortController();
  function listen(target, event, handler, options) {
    target.addEventListener(event, handler, { ...options, signal: controller.signal });
  }
  const stage = root.querySelector(".iso-stage");
  const proof = stage.querySelector("[data-proof]");
  const sheets = [...proof.querySelectorAll("[data-layer]")];
  const guides = [...proof.querySelectorAll("[data-guide]")];
  const callouts = [...proof.querySelectorAll(".callout")];
  const faces = [...proof.querySelectorAll("[data-face]")];
  const columns = [
    {key:"check",w:36}, {key:"version",label:"Version",w:137}, {key:"channel",label:"Channel",w:99},
    {key:"notes",label:"Notes",w:355}, {key:"downloads",label:"Downloads",w:137},
    {key:"published",label:"Published",w:102}, {key:"actions",w:44}
  ];
  const row = 36, tableY = 48, pageSize = 5;
  const shown = records.slice(0, pageSize);
  const pages = Math.max(1, Math.ceil(records.length / pageSize));
  const extraWidth = (width - columns.reduce((sum, column) => sum + column.w, 0)) /
    columns.filter(column => column.label).length;
  let columnX = 0;
  const layout = columns.map(column => {
    const cell = { ...column, x: columnX, w: column.w + (column.label ? extraWidth : 0) };
    columnX += cell.w;
    return cell;
  });
  const notes = r => r.channel === "stable" ? "Maintenance fixes and performance improvements" : "Early access for compatibility testing";
  const num = n => n.toLocaleString("en-GB");
  const esc = s => String(s).replaceAll("&","&amp;").replaceAll('"',"&quot;").replaceAll("<","&lt;").replaceAll(">","&gt;");
  const box = (x,y,w,h,cls,r=0) => `<rect class="${cls}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/>`;
  const text = (x,y,value,cls="",align="start") => `<text class="ink ${cls}" x="${x}" y="${y}" text-anchor="${align}" dominant-baseline="central">${esc(value)}</text>`;
  // Plain SVG, not a backdrop-filtered foreignObject: WebKit drops the isometric transform on
  // foreignObject content and paints its backdrop black. The panes are near-opaque anyway.
  const glass = (x,y,w,h) => `<rect class="frost" x="${x}" y="${y}" width="${w}" height="${h}" rx="2"/>`;
  const glyphs = {
    down:"M-4 -1l4 4 4-4", sort:"M-3 -2l3-3 3 3M-3 2l3 3 3-3", up:"M-4 2l4-4 4 4",
    first:"M-4 -5v10M4 -5l-5 5 5 5",prev:"M2 -5l-5 5 5 5",next:"M-2 -5l5 5-5 5",
    last:"M4 -5v10M-4 -5l5 5-5 5", check:"M-4 0l3 3 6-7", mixed:"M-4 0h8",
    search:"M3 3l4 4M4 0a5 5 0 1 1-10 0a5 5 0 1 1 10 0", clear:"M-3 -3l6 6M-3 3l6-6",
    view:"M-6 -4h12M-6 0h12M-6 4h12M-2 -6v4M3 -2v4M-2 2v4",
    pin:"M-4 -4h8l-1 5 2 2h-10l2-2zM0 3v4", more:"M-6 0h.3M0 0h.3M6 0h.3"
  };
  const icon = (x,y,name) => `<path class="glyph ${name}" transform="translate(${x} ${y})" d="${glyphs[name]}"/>`;
  function renderBase(yBody, yFoot) {
    const bottom = yFoot + row;
    const rows = Array.from({length: (bottom - tableY) / row - 1}, (_, i) =>
      "M0 " + (yBody + i * row) + "h" + width);
    const cols = layout.slice(1).map(({x}) => "M" + x + " " + tableY + "V" + bottom);
    const right = width + rulerOffset;
    const sections = [["Toolbar and spacing", tableY], ["Header", yBody], ["Body", yFoot],
      ["Totals", bottom], ["Space below table", height]];
    const ticks = [0, ...sections.map(([, end]) => end)].map(y => "M" + (right - 5) + " " + y + "h10");
    const labels = sections.map(([name, end], i) => {
      const start = i ? sections[i - 1][1] : 0;
      return `<g><title>${name}: ${end - start} px</title><text class="iso-face-text" data-tone="mid"
        transform="translate(${right + 14} ${(start + end) / 2}) rotate(-90)" text-anchor="middle" font-size="12">${end - start}</text></g>`;
    });
    faces[0].innerHTML = box(0, tableY, width, bottom - tableY, "viewport-outline", 2) +
      `<g class="base-detail"><path class="iso-line" data-tone="faint" d="${[...cols, ...rows].join("")}"/>
        <path class="iso-line" data-tone="blue" d="M${right} 0V${height}${ticks.join("")}"/>${labels.join("")}</g>`;
  }
  function renderBody() {
    const yBody = tableY+row, yFoot = yBody+Math.max(1,shown.length)*row;
    const body = [], sticky = [];
    const channelCount = new Set(records.map(r => r.channel)).size;
    const summary = {version: records.length + " releases", channel: channelCount + (channelCount === 1 ? " channel" : " channels"),
      notes: "Total downloads", downloads: num(records.reduce((sum, r) => sum + r.downloads, 0)), published: records[0]?.published ?? "—"};
    for (const col of layout) {
      const {x,w,key,label} = col;
      const end = key==="published" || key==="downloads";
      const fixed = ["check","version","published","actions"].includes(key);
      const cellFace = fixed ? sticky : body;
      if(fixed) sticky.push(glass(x,tableY,w,yFoot-tableY+row),box(x,tableY,w,yFoot-tableY+row,"pinned-cell"));
      sticky.push(box(x,tableY,w,row,"header-cell"));
      if(key==="check") {
        sticky.push(box(x+10,tableY+10,16,16,"box",4));
      } else if (label) {
        sticky.push(text(end?x+w-11:x+10,tableY+18,label,"head",end?"end":"start"));
        if (key !== "notes") sticky.push(icon(end?x+12:x+w-16,tableY+18,"sort"));
      }
      shown.forEach((r,i)=>{
        const y=yBody+i*row, cy=y+18;
        cellFace.push(box(x,y,w,row,"cell"));
        if(key==="check") cellFace.push(box(x+10,y+10,16,16,r.id==="4.2.0-rc.1"?"box dimmed":"box",4));
        if(key==="version") cellFace.push(text(x+10,cy,r.version,"version"));
        if(key==="channel") cellFace.push(box(x+10,y+9,66,18,"badge "+r.channel,8),
          `<circle class="status ${r.channel}" cx="${x+20}" cy="${cy}" r="2"/>`,text(x+27,cy,r.channel,"small"));
        if(key==="notes") cellFace.push(text(x+10,cy,notes(r),"notes"));
        if(end) cellFace.push(text(x+w-11,cy,key==="downloads"?num(r.downloads):r.published,"numeric","end"));
        if(key==="actions") cellFace.push(icon(x+w/2,cy,"more"));
      });
      cellFace.push(box(x,yFoot,w,row,"footer-cell"));
      if(label) cellFace.push(text(end?x+w-11:x+10,yFoot+18,summary[key],"head",end?"end":"start"));
    }
    renderBase(yBody, yFoot);
    faces[1].innerHTML=body.join(""); faces[2].innerHTML=sticky.join("");
  }
  function renderTools() {
    const navY = 336, fy = navY + 15;
    const control = (x,y,w,ink) => box(x,y,w,30,"control",6) + ink;
    const nav = (id,x,dimmed) => `<g${dimmed ? ' class="dimmed"' : ''}>` +
      box(x+2,navY+2,26,26,"control",5) + icon(x+15,fy,id) + "</g>";
    faces[3].innerHTML = [
      glass(-5,-5,width+10,43), glass(-5,307,width+10,64),
      box(0,0,width-294,32,"control",6), icon(15,16,"search"), text(35,16,"Search releases…","muted"),
      control(width-284,1,179,text(width-274,16,"Channel · Any","small")+icon(width-118,16,"down")),
      control(width-96,1,96,icon(width-79,16,"view")+text(width-63,16,"View")+icon(width-13,16,"down")),
      text(width/2,318,"Release history","muted","middle"), text(2,fy,"0 of "+records.length+" rows selected","muted"),
      control(width-388,navY,154,text(width-379,fy,"Rows per page · "+pageSize,"small")+icon(width-248,fy,"down")),
      nav("first",width-218,true), nav("prev",width-183,true), text(width-112,fy,"1 / "+pages,"numeric","middle"),
      nav("next",width-66,pages===1), nav("last",width-31,pages===1)
    ].join("");
  }
  // Opens exploded so the layer callouts read at once; a click assembles the table.
  let spread = 1, target = 1, frame = 0, last = 0;
  draw();
  if (!interactive) {
    renderBody();
    renderTools();
    return;
  }


  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "anatomy-pose-toggle";
  toggle.setAttribute("aria-label", "Exploded view of data table");
  toggle.setAttribute("aria-pressed", "true");
  root.append(toggle);
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  function draw() {
    proof.setAttribute("transform", "translate(" + (centerX-center[0])*(1-spread) + " " + (330-center[1])*(1-spread) + ")");
    sheets.forEach((g, i) => {
      g.setAttribute("transform", "translate(0 " + (-spread*i*lift*rise) + ")");
      callouts[i].style.opacity = String(Math.max(0, Math.min(1, (spread-0.3)/0.5)));
    });
    guides.forEach((g,i) => {
      const step = (1 + spread * lift) * rise;
      g.setAttribute("d", spread < .02 ? "" : pins.map(([x,y]) =>
        "M" + x + " " + (y-i*step) + "V" + (y-(i+1)*step)).join(""));
    });
  }
  function animate(now) {
    frame = 0;
    const dt = last ? Math.min((now-last)/1000, .1) : 1/60;
    last = now;
    spread += (target-spread) * (1-Math.exp(-dt/.18));
    if (motion.matches || Math.abs(target-spread) < .0005) spread = target;
    draw();
    if (spread !== target) frame = requestAnimationFrame(animate);
  }
  listen(toggle, "click", () => {
    target = target ? 0 : 1;
    toggle.setAttribute("aria-pressed", String(Boolean(target)));
    if (!frame && target !== spread) { last = 0; frame = requestAnimationFrame(animate); }
  });
  return () => {
    toggle.remove();
    controller.abort();
    cancelAnimationFrame(frame);
  };
}
