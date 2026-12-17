// Keep all links except the provider unsubscribe URL on this publication.
// No raw issue HTML, personal annotations, or tracking tokens enter the letter.
export const origin = "https://dailyprompt.si";
const unsubscribe = "{{{RESEND_UNSUBSCRIBE_URL}}}";

function line(value) {
  if (typeof value !== "string" || !value.trim() || value.includes("{{{")) {
    throw new Error("Invalid newsletter text or reserved merge tag.");
  }
  return value.trim().replace(/\s+/g, " ");
}

function html(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function digest(issue, date, postalAddress) {
  if (
    !/^\d{4}-\d\d-\d\d$/.test(date) ||
    issue?.date !== date ||
    !Number.isSafeInteger(issue.edition) ||
    issue.edition < 1 ||
    !Array.isArray(issue.top_news) ||
    !issue.top_news.length ||
    Object.hasOwn(issue, "for_you")
  ) {
    throw new Error("Expected a complete, public edition for this date.");
  }
  const headline = line(issue.headline);
  const dek = line(issue.dek);
  const postal = line(postalAddress);
  const headlines = issue.top_news.map((story) => {
    line(story.summary);
    const url = new URL(story.url);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) {
      throw new Error("Invalid source URL.");
    }
    return line(story.title);
  });
  const brief =
    Array.isArray(issue.brief) && issue.brief.length
      ? issue.brief.slice(0, 5).map(line)
      : headlines.slice(1, 5);
  const title = issue.review ? "Friday review" : "Morning edition";
  const day = new Date(date + "T12:00:00Z").toLocaleDateString("en-US", {
    timeZone: "America/Los_Angeles",
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
  const edition = `No. ${issue.edition} · ${day}`;
  const url = `${origin}/editions/${date}`;
  const action = issue.review ? "Read the week in review" : "Read the full edition";
  const label = "font-size:12px;font-weight:bold;letter-spacing:2px;text-transform:uppercase";
  const text = [
    "The Daily Prompt",
    edition,
    title,
    headline,
    dek,
    ...(brief.length ? ["In brief", brief.map((item) => "• " + item).join("\n")] : []),
    action + " " + url,
    "Archive " + origin + "/editions",
    "The Daily Prompt · " + postal,
    "Unsubscribe " + unsubscribe,
  ].join("\n\n");
  return {
    name: `The Daily Prompt · ${date}`,
    subject: `The Daily Prompt #${issue.edition} · ${headline}`,
    text,
    html: `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="background:#fff;color:#111;margin:0">
<div style="display:none;max-height:0;overflow:hidden">${html(dek)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:620px">
<tr><td style="padding:24px;font:17px/1.55 Georgia,serif;text-align:left">
<div style="font-size:13px;text-align:center">${edition}</div>
<div style="font-size:36px;line-height:1.2;text-align:center;font-weight:bold;margin:8px 0">The Daily Prompt</div>
<div style="border-bottom:5px double #111;padding-bottom:14px;text-align:center;${label}">Superintelligence, delivered daily</div>
<p style="margin:22px 0 10px;${label}">${title}</p>
<h1 style="margin:0 0 12px;font-size:30px;line-height:1.2">${html(headline)}</h1>
<p style="font-style:italic">${html(dek)}</p>
${
  brief.length
    ? `<h2 style="border-top:1px solid #111;padding-top:12px;${label}">In brief</h2>
<ul style="padding-left:20px">${brief.map((t) => `<li style="margin-bottom:10px">${html(t)}</li>`).join("")}</ul>`
    : ""
}
<p><a href="${url}" style="display:inline-block;padding:12px 18px;background:#111;color:#fff;font-weight:bold;text-decoration:none">${action}</a></p>
<p style="font-size:14px"><a href="${origin}/editions" style="color:#111">Browse earlier editions</a></p>
<p style="font-size:13px;border-top:3px solid #111;padding-top:15px">You signed up for The Daily Prompt.<br>
The Daily Prompt · ${html(postal)}<br><a href="${unsubscribe}" style="color:#111">Unsubscribe</a></p>
</td></tr></table></td></tr></table></body></html>`,
  };
}
