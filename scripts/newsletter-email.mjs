// Generate both MIME alternatives from the same public record used by the reader.
// The renderer emits its own email-safe markup, never source HTML or attributes.
import { boardTitle, orderedSections, requiredSections } from "./edition-layout.mjs";
import { arena, boardFor, license, shortDate } from "./leaderboard.mjs";
import { convert } from "./import-archive.mjs";
import { radarLine } from "./radar.mjs";

export const origin = "https://dailyprompt.si";
const unsubscribe = "{{{RESEND_UNSUBSCRIBE_URL}}}";
// Stable copies of the site's Latin fonts. Keep the fallback families inline
// for clients that discard the head, block remote assets or ignore @font-face.
const reading = "'Libre Baskerville',Georgia,'Times New Roman',serif";
const display = "'Playfair Display',Georgia,'Times New Roman',serif";
const masthead = "UnifrakturMaguntia," + display;
const heading = "font-family:" + display + ";font-weight:730;letter-spacing:-.02em";
const label = "font:700 12px/1.5 " + display + ";letter-spacing:1.6px;text-transform:uppercase";
const credit = "font:14px/1.55 " + reading + ";color:#505050";
const fontCss = [
  ["UnifrakturMaguntia", "unifrakturmaguntia", "400"],
  ["Playfair Display", "playfair-display", "400 900"],
  ["Libre Baskerville", "libre-baskerville", "400 700"],
  ["Libre Baskerville", "libre-baskerville-italic", "400 700", "italic"],
].map(([name, file, weight, style = "normal"]) =>
  `@font-face{font-family:'${name}';font-style:${style};font-weight:${weight};font-display:swap;src:url('${origin}/email-fonts/${file}.woff2') format('woff2')}`
).join("\n");
const linkStyle = "color:#161616;text-decoration:underline";
const rule = "border-top:1px solid #bbb";

function line(value) {
  if (typeof value !== "string" || !value.trim() || value.includes("{{") || /^for you\s*[:—-]/i.test(value.trim())) {
    throw new Error("Invalid newsletter text or reserved merge tag.");
  }
  return value.trim().replace(/\s+/g, " ");
}

function escape(value) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function publicSections(issue, date, day) {
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || issue?.date !== date || Object.hasOwn(issue, "for_you")
      || !issue.sections?.length || !issue.top_news?.length || !issue.brief?.length) {
    throw new Error("Expected a complete public edition.");
  }
  // Reuse the importer’s section, annotation and URL checks even on manual runs.
  const checked = convert({
    date, number: issue.edition, blocks: issue.sections, format: issue.format,
    line: day.toUpperCase() + "\nNO. " + issue.edition,
  });
  const sections = checked.sections.slice(1);
  const friday = new Date(date + "T12:00Z").getUTCDay() === 5;
  const names = sections.filter(s => s[1] === "sec").map(s => s[2][0][2][0].trim());
  const required = requiredSections({ format: issue.format, edition: issue.edition, review: friday });
  if (required.some(name => !names.includes(name)) || checked.review !== friday
      || sections.some(s => !s[2].length || (s[1] === "sec" && !s[2][1]?.[2]?.length))
      || checked.headline !== issue.headline || checked.dek !== issue.dek
      || checked.top_news.length !== issue.top_news.length
      || JSON.stringify(checked.brief) !== JSON.stringify(issue.brief)) {
    throw new Error("Incomplete or inconsistent full edition. No email prepared.");
  }
  return sections;
}

// One pass preserves the article order, list numbers, captions and original links.
function render(node, section, parent = "", index = 0) {
  if (typeof node === "string") {
    const text = line(node);
    return { html: escape(text), text };
  }
  const [tag, kind, children, href] = node;
  const practice = kind === "you" && ["Top news", "Top 3 skills"].includes(section) && tag === "p"
    && children.length === 2 && JSON.stringify(children[0]) === '["b","",["In practice:"]]' && typeof children[1] === "string";
  if (kind === "you" && !practice && !(section === "Prompt codes" && parent === "card" && tag === "p"
      && children.length === 2 && JSON.stringify(children[0]) === '["b","",["Try"]]'
      && typeof children[1] === "string")) {
    throw new Error("Unexpected annotation in email.");
  }
  if (tag === "a") {
    const url = new URL(line(href));
    const title = line(children[0]);
    const bare = /^https?:\/\//i.test(title);
    const caption = bare ? url.hostname.replace(/^www\./, "") : title;
    return {
      html: '<a style="' + linkStyle + '" href="' + escape(url.href) + '">' + escape(caption) + "</a>",
      text: bare ? url.href : title + " (" + url.href + ")",
    };
  }
  const tokens = children.map((child, i) => render(child, section, kind || tag, i));
  const inline = ["p", "h2", "h3", "span", "b", "small", "dt", "dd", "blockquote"].includes(tag)
    || kind === "src" || kind === "who";
  const html = tokens.map(x => x.html).join(inline ? " " : "");
  const text = tokens.map(x => x.text).join(inline ? " " : "").trim();
  const wrap = (element, style, plain = text + "\n\n") => ({
    html: "<" + element + (style ? ' style="' + style + '"' : "") + ">" + html + "</" + element + ">",
    text: plain,
  });

  switch (tag) {
    case "section": return wrap("div", kind === "week" ? "margin-top:30px;padding:16px;background:#f5f4ef" : "");
    case "h2": return wrap("h2", heading + ";margin:30px 0 12px;border-top:3px solid #171717;padding-top:10px;font-size:26px;line-height:1.2");
    case "small": return wrap("span", "display:block;font:italic 16px/1.5 " + reading + ";letter-spacing:normal;margin-top:5px", "\n" + text);
    case "h3": return wrap("h3", heading + ";margin:0 0 8px;font-size:22px;line-height:1.2", text + "\n");
    case "article": return wrap("div", (index ? rule + ";padding-top:18px;" : "") + "margin-bottom:20px");
    case "blockquote": return wrap("blockquote", "margin:0 0 8px;font:italic 20px/1.55 " + reading);
    case "b": return parent === "div"
      ? wrap("strong", heading + ";display:block;font-size:19px", text + "\n")
      : wrap("strong", "", text);
    case "p": {
      if (kind === "you") return wrap("p", "margin:10px 0;padding:12px;background:#f5f4ef;border-left:3px solid #222");
      if (kind === "prompt") return wrap("p", "margin:12px 0;padding:16px;border:1px solid #171717;background:#fff;font:16px/1.65 " + reading);
      if (kind === "note") return wrap("p", "font-size:15px;font-style:italic;margin:8px 0");
      return wrap("p", "margin:8px 0 12px");
    }
    case "span": {
      if (kind === "kicker") return wrap("div", label + ";margin:14px 0 6px", text + "\n");
      if (kind === "num") return wrap("div", label + ";margin-bottom:3px", text + ". ");
      if (kind === "new") return wrap("span", label + ";background:#111;color:#fff;padding:2px 7px;margin-right:8px", text + " ");
      if (kind === "chip") return wrap("span", label + ";margin-right:8px", text + " ");
      if (kind === "src" || kind === "meta") return wrap("span", credit, text + "\n");
      return wrap("span", "", text);
    }
    case "ul":
    case "ol": return wrap(tag, "padding-left:24px;margin:8px 0 14px;" + (kind === "sources" ? credit : ""));
    case "li": return wrap("li", "margin-bottom:7px", (parent === "ul" ? "• " : index + 1 + ". ") + text + (children.length > 1 ? "\n\n" : "\n"));
    case "dl": return wrap("div", "margin:10px 0");
    case "dt": return wrap("strong", "font-family:" + display, text + "  ");
    case "dd": return { html: " " + html + "<br>", text: text + "\n" };
    case "div": {
      if (kind === "card") return wrap("div", (index ? rule + ";padding-top:16px;" : "") + "margin-bottom:20px");
      if (kind === "src" || kind === "who") return wrap("div", credit + ";margin:6px 0");
      if (parent === "grid") return wrap("div", "margin:12px 0;" + rule + ";padding-top:12px");
      if (kind === "try") return wrap("div", "padding:16px;background:#f5f4ef");
      return wrap("div", "");
    }
    default: throw new Error("Unsupported email content.");
  }
}

function rankings(board, url) {
  const note = "Ranked by people’s votes on Arena. Top three in each category.";
  const checked = "Checked " + shortDate(board.checked, true);
  const html = [
    '<h2 style="' + heading + ';margin:30px 0 6px;border-top:3px solid #171717;padding-top:10px;font-size:26px;line-height:1.2">' + boardTitle + '</h2>',
    '<div style="' + credit + '">' + checked + '</div>',
    '<p style="font-size:14px;font-style:italic;margin:6px 0 15px">' + note + '</p>',
  ];
  const text = [boardTitle, checked, note];
  for (const { title, date, url: source, models } of board.groups) {
    const updated = "Arena updated " + shortDate(date, date.slice(0, 4) !== board.checked.slice(0, 4));
    text.push("", title + " · " + updated + " · " + source);
    html.push('<div style="border-top:1px solid;margin-top:14px;padding:9px 0 5px"><a href="' + source +
      '" style="' + label + ';color:#161616;text-decoration:underline">' + title + ' →</a> &nbsp; <span style="' +
      credit + ';font-size:12px">' + updated + '</span></div>',
      '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="table-layout:fixed">');
    for (const row of models) {
      const maker = line(row.maker) + (row.movement ? " · " + row.movement : "");
      const name = line(row.name);
      text.push(row.rank + ". " + name + " · " + maker + " · " + row.score);
      html.push('<tr><td width="32" style="' + rule + ';vertical-align:middle">' +
        '<div style="width:22px;text-align:center;font:italic 15px/22px ' + reading +
        (row.rank === 1 ? ';background:#111;color:#fff' : '') + '">' + row.rank + '</div></td>',
        '<td style="' + rule + ';padding:8px 0;font:700 16px/1.4 ' + display + ';overflow-wrap:anywhere">' +
        escape(name) + ' <span style="font:12px/1.4 Arial,sans-serif;color:#505050">' + escape(maker) + '</span></td>',
        '<td width="52" align="right" style="' + rule + ';font:14px Arial,sans-serif">' + row.score + '</td></tr>');
    }
    html.push("</table>");
  }
  if (board.moved) {
    const moved = line(board.moved);
    text.push("", "What moved: " + moved);
    html.push('<p style="margin:14px 0;padding:12px;background:#f5f4ef;font-size:15px"><strong>What moved:</strong> ' + escape(moved) + '</p>');
  }
  text.push("", "Source: Arena " + arena, "CC BY 4.0 · Ratings rounded " + license, url + "#leaderboard");
  html.push('<div style="font:13px/1.6 Arial,sans-serif;border-top:1px solid;padding-top:10px;color:#505050">' +
    'Source: <a style="' + linkStyle + '" href="' + arena + '">Arena</a> · <a style="' +
    linkStyle + '" href="' + license + '">CC BY 4.0</a> · Ratings rounded &nbsp; ' +
    '<a style="' + linkStyle + '" href="' + url + '#leaderboard">View on the website →</a></div>');
  return { html: html.join(""), text: text.join("\n") };
}

function watchBlocks(sections, format, board, url, lead, summary) {
  // Use the issue headline once. Older issues keep the alternate headline with the sources.
  const [first] = sections.find(s => s[1] === "sec" && s[2][0][2][0].trim() === "Top news")[2][1][2];
  const alternate = render(first[2][0], "Top news").text.trim();
  return orderedSections(sections, format).map(({ name, block }) => {
    if (name === boardTitle) return rankings(board, url);
    if (name === "Top news") {
      const [title, stories] = block[2];
      const intro = render(title, name);
      const [, ...body] = first[2];
      const story = render(["div", "", [["article", "story", body]]], name);
      const rest = render(["div", "cols news", stories[2].slice(1)], name);
      const parts = [intro, lead, story, summary, { ...rest, html: '<div style="height:24px"></div>' + rest.html }];
      return { html: parts.map(p => p.html).join(""), text: parts.map(p => p.text.trim()).join("\n\n") };
    }
    if (name === "Sources") {
      const [title, ...items] = block[2];
      return render(["section", "sec", [title, ["p", "note", ["Lead story · " + alternate]], ...items]], name);
    }
    return render(block, name);
  });
}

export function digest(issue, date, postalAddress, board = boardFor(date), radar = radarLine(date)) {
  const day = new Date(date + "T12:00:00Z").toLocaleDateString("en-US", { dateStyle: "full", timeZone: "UTC" });
  const sections = publicSections(issue, date, day);
  const headline = line(issue.headline);
  const dek = line(issue.dek);
  const postal = line(postalAddress);
  issue.brief.forEach(line);
  // An item without a full story below carries its own source link.
  const brief = issue.sections[0][2].find(n => n[1] === "brief")[2].find(n => n[0] === "ul")[2]
    .map(li => li[2].map(n => render(n, "In 60 seconds")))
    .map(parts => ({ html: parts.map(p => p.html).join(" "), text: parts.map(p => p.text).join(" ") }));
  const edition = "No. " + issue.edition + " · " + day;
  const url = origin + "/editions/" + date;
  const lead = {
    html: [
      '<h1 style="font-family:' + display + ';font-weight:730;margin:22px 0 10px;font-size:33px;line-height:1.12;letter-spacing:-.035em">' + escape(headline) + '</h1>',
      '<p style="font-style:italic;margin:12px 0 20px">' + escape(dek) + '</p>',
    ].join(""),
    text: headline + "\n\n" + dek,
  };
  const summary = {
    html: [
      '<div style="padding:16px;background:#f5f4ef;border-left:3px solid #222"><h2 style="' + label + ';margin:0 0 8px">In 60 seconds</h2>',
      '<ul style="padding-left:20px;margin:0;font-size:16px">' + brief.map(t => '<li style="margin-bottom:8px">' + t.html + '</li>').join("") + '</ul></div>',
    ].join(""),
    text: "In 60 seconds\n" + brief.map(item => "• " + item.text).join("\n"),
  };
  if (radar) {
    const { intro, link, path } = radar;
    summary.html += '<p style="margin:14px 0 0;padding:12px 16px;border:1px solid #171717"><strong style="font-family:' + display + '">Release Radar:</strong> ' +
      escape(line(intro)) + ' <a style="' + linkStyle + '" href="' + origin + escape(path) + '">' + escape(line(link)) + '</a></p>';
    summary.text += "\n\nRelease Radar: " + line(intro) + " " + line(link) + " (" + origin + path + ")";
  }
  const blocks = board ? watchBlocks(sections, issue.format, board, url, lead, summary)
    : [lead, summary, ...sections.map(s => render(s, s[1] === "week" ? "Week in review" : s[2][0][2][0].trim()))];
  const jump = board ? ' · <a style="' + linkStyle + ';white-space:nowrap" href="' + url + '#leaderboard">AI Leaderboard</a>' : "";
  const text = [
    "The Daily Prompt", edition, "View online " + url + (board ? "\nAI Leaderboard " + url + "#leaderboard" : ""),
    ...blocks.map(b => b.text.trim()),
    "Browse earlier editions " + origin + "/editions",
    "The Daily Prompt · " + postal,
    "Unsubscribe " + unsubscribe,
  ].join("\n\n").replace(/ +\n/g, "\n");

  const html = [
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
    '<!--[if !mso]><!--><style>' + fontCss + '</style><!--<![endif]-->',
    '<!--[if mso]><style>body,td,div,h1,h2,h3,p,span,strong,li,a,blockquote{font-family:Georgia,serif!important}</style><![endif]--></head>',
    '<body style="background:#fff;color:#161616;margin:0">',
    '<div style="display:none;max-height:0;overflow:hidden">' + escape(dek) + '</div>',
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">',
    '<!--[if mso]><table role="presentation" width="640"><tr><td><![endif]-->',
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;table-layout:fixed">',
    '<tr><td style="padding:18px 5% 28px;font:16px/1.65 ' + reading + ';text-align:left;overflow-wrap:anywhere;word-wrap:break-word">',
    '<div style="font:13px/1.5 ' + display + ';text-align:center">' + edition + ' · <a style="' + linkStyle + ';white-space:nowrap" href="' + url + '">View online</a>' + jump + '</div>',
    '<div style="font:400 36px/1.15 ' + masthead + ';font-size:min(10vw,62px);text-align:center;margin:16px 0 10px">The Daily Prompt</div>',
    '<div style="font:400 12px/1.55 ' + display + ';letter-spacing:.2em;text-transform:uppercase;text-align:center;border-top:5px double #111;padding-top:10px">Superintelligence, delivered daily</div>',
    ...blocks.map(b => b.html),
    '<div style="margin-top:28px;border-top:4px double #111;padding-top:16px;text-align:center">',
    '<a href="' + origin + '/editions" style="' + linkStyle + '">Browse earlier editions</a>',
    '<p style="' + credit + '">You signed up for The Daily Prompt.<br>The Daily Prompt · ' + escape(postal) + '<br>',
    '<a href="' + unsubscribe + '" style="' + linkStyle + '">Unsubscribe</a></p></div>',
    '</td></tr></table><!--[if mso]></td></tr></table><![endif]--></td></tr></table></body></html>',
  ].join("\n");
  return { name: "The Daily Prompt · " + date, subject: "The Daily Prompt #" + issue.edition + " · " + headline, text, html };
}
