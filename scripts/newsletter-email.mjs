// Generate both MIME alternatives from the same public record used by the reader.
// The renderer emits its own email-safe markup, never source HTML or attributes.
import { convert } from "./import-archive.mjs";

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
    date, number: issue.edition, blocks: issue.sections,
    line: day.toUpperCase() + "\nNO. " + issue.edition,
  });
  const sections = checked.sections.slice(1);
  const friday = new Date(date + "T12:00Z").getUTCDay() === 5;
  const names = sections.filter(s => s[1] === "sec").map(s => s[2][0][2][0].trim());
  // Editions 1–20 predate the current twelve-section format.
  const required = ["Top news", "Try this today", "Top 3 bots", "Top 3 skills", "Side hustle desk",
    "Thought leaders", "What everyday people are doing", "How others stay current", "Sources"];
  if (issue.edition >= 21) required.push("New tools radar", "Prompt codes", "Poll of the day");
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
  if (kind === "you" && !(section === "Prompt codes" && parent === "card" && tag === "p"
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
      if (kind === "note") return wrap("p", "font-size:15px;font-style:italic;margin:8px 0");
      return wrap("p", "margin:8px 0 12px");
    }
    case "span": {
      if (kind === "kicker") return wrap("div", label + ";margin:14px 0 6px", text + "\n");
      if (kind === "num") return wrap("div", label + ";margin-bottom:3px", text + ". ");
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

export function digest(issue, date, postalAddress) {
  const day = new Date(date + "T12:00:00Z").toLocaleDateString("en-US", { dateStyle: "full", timeZone: "UTC" });
  const sections = publicSections(issue, date, day);
  const blocks = sections.map(s => render(s, s[1] === "week" ? "Week in review" : s[2][0][2][0].trim()));
  const headline = line(issue.headline);
  const dek = line(issue.dek);
  const postal = line(postalAddress);
  const brief = issue.brief.map(line);
  const edition = "No. " + issue.edition + " · " + day;
  const url = origin + "/editions/" + date;
  const text = [
    "The Daily Prompt", edition, "View online " + url, headline, dek,
    "In 60 seconds\n" + brief.map(item => "• " + item).join("\n"),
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
    '<div style="font:13px/1.5 ' + display + ';text-align:center">' + edition + ' · <a style="' + linkStyle + ';white-space:nowrap" href="' + url + '">View online</a></div>',
    '<div style="font:400 36px/1.15 ' + masthead + ';font-size:min(10vw,62px);text-align:center;margin:16px 0 10px">The Daily Prompt</div>',
    '<div style="font:400 12px/1.55 ' + display + ';letter-spacing:.2em;text-transform:uppercase;text-align:center;border-top:5px double #111;padding-top:10px">Superintelligence, delivered daily</div>',
    '<h1 style="font-family:' + display + ';font-weight:730;margin:22px 0 10px;font-size:33px;line-height:1.12;letter-spacing:-.035em">' + escape(headline) + '</h1>',
    '<p style="font-style:italic;margin:12px 0 20px">' + escape(dek) + '</p>',
    '<div style="padding:16px;background:#f5f4ef;border-left:3px solid #222"><h2 style="' + label + ';margin:0 0 8px">In 60 seconds</h2>',
    '<ul style="padding-left:20px;margin:0;font-size:16px">' + brief.map(t => '<li style="margin-bottom:8px">' + escape(t) + '</li>').join("") + '</ul></div>',
    ...blocks.map(b => b.html),
    '<div style="margin-top:28px;border-top:4px double #111;padding-top:16px;text-align:center">',
    '<a href="' + origin + '/editions" style="' + linkStyle + '">Browse earlier editions</a>',
    '<p style="' + credit + '">You signed up for The Daily Prompt.<br>The Daily Prompt · ' + escape(postal) + '<br>',
    '<a href="' + unsubscribe + '" style="' + linkStyle + '">Unsubscribe</a></p></div>',
    '</td></tr></table><!--[if mso]></td></tr></table><![endif]--></td></tr></table></body></html>',
  ].join("\n");
  return { name: "The Daily Prompt · " + date, subject: "The Daily Prompt #" + issue.edition + " · " + headline, text, html };
}
