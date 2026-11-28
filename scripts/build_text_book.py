#!/usr/bin/env python3
"""
توليد النسخة النصية الكاملة للكتاب الصوتي «بصيرة تتحدى الظلام»
بصيغتي Markdown وHTML المنسّق للطباعة (PDF) مباشرة من مصدر البيانات الواحد
(js/book-config.js و js/chapters-data.js).
"""

import html
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONFIG_JS = ROOT / "js" / "book-config.js"
CHAPTERS_JS = ROOT / "js" / "chapters-data.js"
OUT_DIR = ROOT / "book-text"


def load_data():
    node_code = (
        f"global.window = {{}}; "
        f"require({json.dumps(str(CONFIG_JS))}); "
        f"require({json.dumps(str(CHAPTERS_JS))}); "
        f"console.log(JSON.stringify({{config: window.BOOK_CONFIG, chapters: window.BOOK_CHAPTERS}}));"
    )
    raw = subprocess.check_output(["node", "-e", node_code], text=True)
    return json.loads(raw)


def format_duration(sec: int) -> str:
    m = sec // 60
    s = sec % 60
    return f"{m:02d}:{s:02d}"


def build_markdown(config: dict, chapters: list[dict]) -> str:
    lines = [
        '<div dir="rtl">',
        "",
        f"# {config['title']}",
        f"### {config['subtitle']}",
        "",
        f"> {config['description']}",
        "",
        f"- **{config['credits']['projectType']}** — {config['credits']['department']}",
        f"- {config['credits']['studentName']}",
        f"- {config['credits']['supervisorName']}",
        f"- {config['credits']['academicYear']}",
        "",
        "---",
        "",
        "## فهرس الفصول",
        "",
    ]

    last_story_num = len(chapters) - 2
    for ch in chapters:
        dur = format_duration(ch["durationSeconds"])
        heading = f"{ch['label']}: {ch['person']} — {ch['title']}" if 1 <= ch["number"] <= last_story_num else f"{ch['label']}: {ch['title']}"
        lines.append(f"- **{heading}** ({ch['field']} — المدة الصوتية: `{dur}`)")

    lines.append("\n---\n")

    for ch in chapters:
        if 1 <= ch["number"] <= last_story_num:
            lines.append(f"## {ch['label']}: {ch['person']}")
            lines.append(f"### {ch['title']}")
            lines.append(f"**المجال:** {ch['field']} | **الحقبة:** {ch['era']} | **البلد:** {ch['country']}")
        else:
            lines.append(f"## {ch['label']}: {ch['title']}")
        lines.append("")
        lines.append(f"> «{ch['quote']}»")
        lines.append("")
        for p in ch["paragraphs"]:
            lines.append(p)
            lines.append("")
        lines.append("---\n")

    lines.append("</div>")
    return "\n".join(lines)


def build_html(config: dict, chapters: list[dict]) -> str:
    esc = html.escape
    toc_items = []
    chapter_sections = []
    last_story_num = len(chapters) - 2

    for ch in chapters:
        dur = format_duration(ch["durationSeconds"])
        display_name = f"{ch['label']}: {ch['person']} — {ch['title']}" if 1 <= ch["number"] <= last_story_num else f"{ch['label']}: {ch['title']}"
        toc_items.append(
            f'<li><a href="#{esc(ch["id"])}"><span>{esc(display_name)}</span><span class="toc-meta">{esc(ch["field"])} • {dur}</span></a></li>'
        )

        meta_line = (
            f'<p class="meta">{esc(ch["field"])} • {esc(ch["era"])} • {esc(ch["country"])}</p>'
            if 1 <= ch["number"] <= last_story_num
            else f'<p class="meta">{esc(ch["field"])}</p>'
        )
        paras_html = "\n".join(f"<p>{esc(p)}</p>" for p in ch["paragraphs"])
        h2_text = f"{ch['label']}: {ch['person']}" if 1 <= ch["number"] <= last_story_num else ch["label"]

        chapter_sections.append(
            f"""
    <article id="{esc(ch['id'])}" class="chapter">
      <header class="chapter-head">
        <span class="chapter-kicker">{esc(h2_text)}</span>
        <h2>{esc(ch['title'])}</h2>
        {meta_line}
      </header>
      <blockquote class="quote">«{esc(ch['quote'])}»</blockquote>
      <div class="chapter-body">
        {paras_html}
      </div>
    </article>"""
        )

    return f"""<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{esc(config['title'])} — النسخة النصية الكاملة</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Amiri:wght@400;700&family=IBM+Plex+Sans+Arabic:wght@400;600;700&display=swap" rel="stylesheet">
  <style>
    :root {{
      --bg: #faf7f0;
      --surface: #ffffff;
      --ink: #1a1917;
      --muted: #5b554c;
      --accent: #9a5b0c;
      --border: #e2dac9;
    }}
    * {{ box-sizing: border-box; }}
    body {{
      margin: 0;
      font-family: "IBM Plex Sans Arabic", Tahoma, sans-serif;
      background: var(--bg);
      color: var(--ink);
      line-height: 1.9;
    }}
    .top-bar {{
      background: #121417;
      color: #f5f2eb;
      padding: 0.8rem 1.25rem;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.75rem;
    }}
    .top-bar a, .top-bar button {{
      background: #e5a93c;
      color: #121417;
      border: 0;
      border-radius: 8px;
      padding: 0.45rem 0.95rem;
      font-family: inherit;
      font-weight: 700;
      font-size: 0.9rem;
      text-decoration: none;
      cursor: pointer;
    }}
    .top-bar .back-link {{
      background: #232830;
      color: #f5f2eb;
      border: 1px solid #464e5c;
    }}
    .container {{
      max-width: 820px;
      margin: 2rem auto;
      padding: 0 1.25rem 3rem;
    }}
    .cover-page {{
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 2.5rem 2rem;
      text-align: center;
      margin-bottom: 2rem;
    }}
    .cover-page img {{
      width: 220px;
      height: 220px;
      object-fit: cover;
      border-radius: 14px;
      margin-bottom: 1.25rem;
      border: 1px solid var(--border);
    }}
    .cover-page h1 {{
      font-family: "Amiri", Georgia, serif;
      font-size: 2.5rem;
      margin: 0 0 0.4rem;
    }}
    .cover-page .subtitle {{
      font-size: 1.15rem;
      color: var(--accent);
      font-weight: 600;
      margin: 0 0 1rem;
    }}
    .cover-page .desc {{
      color: var(--muted);
      max-width: 620px;
      margin: 0 auto 1.25rem;
    }}
    .credits {{
      font-size: 0.92rem;
      color: var(--muted);
      border-top: 1px solid var(--border);
      padding-top: 1rem;
    }}
    .toc {{
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 1.75rem 2rem;
      margin-bottom: 2rem;
    }}
    .toc h2 {{
      font-family: "Amiri", Georgia, serif;
      margin-top: 0;
      font-size: 1.7rem;
    }}
    .toc ol {{
      padding-right: 1.2rem;
      margin: 0;
    }}
    .toc li {{
      margin-bottom: 0.55rem;
    }}
    .toc a {{
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 0.5rem;
      color: var(--ink);
      text-decoration: none;
      border-bottom: 1px dashed var(--border);
      padding-bottom: 0.35rem;
    }}
    .toc a:hover {{
      color: var(--accent);
    }}
    .toc-meta {{
      color: var(--muted);
      font-size: 0.88rem;
    }}
    .chapter {{
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 2rem;
      margin-bottom: 2rem;
      page-break-before: always;
    }}
    .chapter-kicker {{
      color: var(--accent);
      font-weight: 700;
      font-size: 0.95rem;
    }}
    .chapter h2 {{
      font-family: "Amiri", Georgia, serif;
      font-size: 1.9rem;
      margin: 0.25rem 0 0.35rem;
    }}
    .meta {{
      color: var(--muted);
      font-size: 0.92rem;
      margin: 0 0 1.25rem;
    }}
    .quote {{
      margin: 0 0 1.4rem;
      padding: 0.9rem 1.2rem;
      background: #f7f1e3;
      border-right: 4px solid var(--accent);
      border-radius: 8px;
      font-family: "Amiri", Georgia, serif;
      font-size: 1.3rem;
    }}
    .chapter-body p {{
      font-size: 1.08rem;
      margin: 0 0 1.1rem;
      text-align: justify;
    }}
    @media print {{
      .top-bar {{ display: none; }}
      body {{ background: #ffffff; }}
      .container {{ margin: 0; max-width: 100%; padding: 0; }}
      .cover-page, .toc, .chapter {{
        border: 0;
        border-radius: 0;
        padding: 1rem 0;
        margin: 0;
      }}
    }}
  </style>
</head>
<body>
  <div class="top-bar">
    <a class="back-link" href="../index.html">العودة إلى منصة الكتاب الصوتي</a>
    <button type="button" onclick="window.print()">طباعة / حفظ كملف PDF</button>
  </div>

  <main class="container">
    <section class="cover-page">
      <img src="../assets/cover.jpg" alt="غلاف كتاب بصيرة تتحدى الظلام">
      <h1>{esc(config['title'])}</h1>
      <p class="subtitle">{esc(config['subtitle'])}</p>
      <p class="desc">{esc(config['description'])}</p>
      <div class="credits">
        <p>{esc(config['credits']['projectType'])} — {esc(config['credits']['department'])}</p>
        <p>{esc(config['credits']['studentName'])} • {esc(config['credits']['supervisorName'])}</p>
        <p>{esc(config['credits']['academicYear'])}</p>
      </div>
    </section>

    <nav class="toc" aria-label="فهرس الكتاب">
      <h2>فهرس الفصول</h2>
      <ol>
        {"".join(toc_items)}
      </ol>
    </nav>

    {"".join(chapter_sections)}
  </main>
</body>
</html>
"""


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    data = load_data()
    config = data["config"]
    chapters = data["chapters"]

    (OUT_DIR / "baseera-book.md").write_text(build_markdown(config, chapters), encoding="utf-8")
    (OUT_DIR / "baseera-book.html").write_text(build_html(config, chapters), encoding="utf-8")
    print("Built book-text/baseera-book.md and book-text/baseera-book.html successfully.")


if __name__ == "__main__":
    main()
