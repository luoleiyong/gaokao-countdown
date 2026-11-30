# -*- coding: utf-8 -*-
"""把题库 bank.json 导出成 Word 预览文档（每科一份 + 合并一份）。"""
import json
import os
import sys

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

sys.stdout.reconfigure(encoding="utf-8")

ROOT = r"D:\桌面\高考倒计时"
BANK = os.path.join(ROOT, "题库")
OUT = os.path.join(ROOT, "题库", "预览")

SUBJECTS = [
    ("数学", "math"),
    ("化学", "chemistry"),
    ("生物", "biology"),
]
LV_NAME = {1: "基础", 2: "中等", 3: "难题"}
CN = "等线"
LATIN = "Calibri"


def set_font(run, size=None, bold=None, color=None, name_cn=CN):
    run.font.name = LATIN
    rpr = run._element.get_or_add_rPr()
    rf = rpr.find(qn("w:rFonts"))
    if rf is None:
        rf = rpr.makeelement(qn("w:rFonts"), {})
        rpr.append(rf)
    rf.set(qn("w:eastAsia"), name_cn)
    rf.set(qn("w:ascii"), LATIN)
    rf.set(qn("w:hAnsi"), LATIN)
    if size is not None:
        run.font.size = Pt(size)
    if bold is not None:
        run.font.bold = bold
    if color is not None:
        run.font.color.rgb = RGBColor(*color)


def setup(doc):
    st = doc.styles["Normal"]
    st.font.name = LATIN
    st.font.size = Pt(10.5)
    st.element.rPr.rFonts.set(qn("w:eastAsia"), CN)
    for sec in doc.sections:
        sec.top_margin = Cm(2.0)
        sec.bottom_margin = Cm(2.0)
        sec.left_margin = Cm(2.2)
        sec.right_margin = Cm(2.2)


def para(doc, text="", size=10.5, bold=False, color=None, align=None, space_after=4, indent=None):
    p = doc.add_paragraph()
    pf = p.paragraph_format
    pf.space_after = Pt(space_after)
    pf.space_before = Pt(0)
    if indent is not None:
        pf.left_indent = Cm(indent)
    if align is not None:
        p.alignment = align
    if text:
        set_font(p.add_run(text), size, bold, color)
    return p


def heading(doc, text, level=1):
    sizes = {0: 20, 1: 15, 2: 12.5}
    colors = {0: (0x1A, 0x1A, 0x1A), 1: (0x8B, 0x1E, 0x1E), 2: (0x33, 0x33, 0x33)}
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(10 if level else 0)
    p.paragraph_format.space_after = Pt(6)
    set_font(p.add_run(text), sizes.get(level, 12), True, colors.get(level))
    return p


def add_image(doc, rel_path):
    src = os.path.join(BANK, SUBJ_DIR[0], rel_path)
    if not os.path.exists(src):
        para(doc, "［配图缺失：%s］" % rel_path, 9, False, (0xB0, 0x30, 0x30))
        return False
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_after = Pt(6)
    try:
        p.add_run().add_picture(src, width=Cm(11.5))
    except Exception as exc:
        para(doc, "［配图无法嵌入：%s］" % exc, 9, False, (0xB0, 0x30, 0x30))
        return False
    cap = para(doc, "图：%s" % os.path.basename(rel_path), 8.5, False, (0x88, 0x88, 0x88),
               WD_ALIGN_PARAGRAPH.CENTER, space_after=8)
    return True


def render_judge(doc, it):
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(2)
    p.paragraph_format.space_before = Pt(6)
    set_font(p.add_run("[%s] " % it["id"]), 9.5, False, (0x88, 0x88, 0x88))
    set_font(p.add_run(it["q"]), 10.5)
    ans = "正确" if it["a"] else "错误"
    meta = doc.add_paragraph()
    meta.paragraph_format.space_after = Pt(1)
    meta.paragraph_format.left_indent = Cm(0.4)
    set_font(meta.add_run("答案："), 9.5, True, (0x8B, 0x1E, 0x1E))
    set_font(meta.add_run(ans + "　"), 9.5, True, (0x8B, 0x1E, 0x1E))
    set_font(meta.add_run("难度：%s　" % LV_NAME.get(it["lv"], it["lv"])), 9.5, False, (0x77, 0x77, 0x77))
    if it.get("f"):
        set_font(meta.add_run("公式：%s" % it["f"]), 9.5, False, (0x44, 0x66, 0x99))
    for label, key, color in (("解析", "why", (0x33, 0x33, 0x33)), ("提示", "h", (0x77, 0x77, 0x77))):
        lp = doc.add_paragraph()
        lp.paragraph_format.space_after = Pt(1)
        lp.paragraph_format.left_indent = Cm(0.4)
        set_font(lp.add_run("%s：" % label), 9.5, True, color)
        set_font(lp.add_run(it.get(key, "")), 9.5, False, color)
    if it.get("img"):
        add_image(doc, it["img"])


def render_choice(doc, it):
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(2)
    p.paragraph_format.space_before = Pt(6)
    set_font(p.add_run("[%s] " % it["id"]), 9.5, False, (0x88, 0x88, 0x88))
    set_font(p.add_run(it["q"]), 10.5)
    for i, opt in enumerate(it["o"]):
        op = doc.add_paragraph()
        op.paragraph_format.space_after = Pt(1)
        op.paragraph_format.left_indent = Cm(0.7)
        set_font(op.add_run("%s. " % "ABCD"[i]), 10.5, True,
                 (0x8B, 0x1E, 0x1E) if i == it["a"] else (0x55, 0x55, 0x55))
        set_font(op.add_run(opt), 10.5, i == it["a"], (0x33, 0x33, 0x33))
    meta = doc.add_paragraph()
    meta.paragraph_format.space_after = Pt(1)
    meta.paragraph_format.left_indent = Cm(0.4)
    set_font(meta.add_run("答案："), 9.5, True, (0x8B, 0x1E, 0x1E))
    set_font(meta.add_run("%s　" % "ABCD"[it["a"]], ), 9.5, True, (0x8B, 0x1E, 0x1E))
    set_font(meta.add_run("难度：%s　" % LV_NAME.get(it["lv"], it["lv"])), 9.5, False, (0x77, 0x77, 0x77))
    if it.get("f"):
        set_font(meta.add_run("公式：%s" % it["f"]), 9.5, False, (0x44, 0x66, 0x99))
    for label, key, color in (("解析", "why", (0x33, 0x33, 0x33)), ("提示", "h", (0x77, 0x77, 0x77))):
        lp = doc.add_paragraph()
        lp.paragraph_format.space_after = Pt(1)
        lp.paragraph_format.left_indent = Cm(0.4)
        set_font(lp.add_run("%s：" % label), 9.5, True, color)
        set_font(lp.add_run(it.get(key, "")), 9.5, False, color)
    if it.get("img"):
        add_image(doc, it["img"])


def build(folder, subject, out_path, title_extra=""):
    global SUBJ_DIR
    SUBJ_DIR = [folder]
    data = json.load(open(os.path.join(BANK, folder, "bank.json"), encoding="utf-8"))
    doc = Document()
    setup(doc)
    heading(doc, "%s 题库预览%s" % (folder, title_extra), 0)
    para(doc, "版本 %s　更新日期 %s　判断题 %d 道　选择题 %d 道　合计 %d 道"
         % (data.get("version"), data.get("updatedAt"), len(data["judge"]),
            len(data["choice"]), len(data["judge"]) + len(data["choice"])),
         9.5, False, (0x77, 0x77, 0x77))
    para(doc, "说明：本文件为题库内容核对稿，答案、解析、提示与配图与程序内实际显示一致。",
         9, False, (0x99, 0x99, 0x99), space_after=2)
    para(doc, "本文件只收录从复习资料中新增的题目，程序原有内置题库的题目不在此列。",
         9, False, (0x99, 0x99, 0x99), space_after=8)

    heading(doc, "一、判断题（%d 道）" % len(data["judge"]), 1)
    for it in data["judge"]:
        render_judge(doc, it)

    doc.add_page_break()
    heading(doc, "二、选择题（%d 道）" % len(data["choice"]), 1)
    for it in data["choice"]:
        render_choice(doc, it)

    doc.save(out_path)
    return len(data["judge"]) + len(data["choice"])



def build_combined(out_path):
    doc = Document()
    setup(doc)
    heading(doc, "高考倒计时 · 外部题库预览合集", 0)
    para(doc, "本文件汇总数学、化学、生物三科从高考复习资料中整理出的题目，用于内容核对。答案、解析、提示与配图与程序内实际显示一致。",
         9.5, False, (0x77, 0x77, 0x77), space_after=2)
    para(doc, "只收录资料新增题目，程序原有内置题库的题目不在此列。",
         9.5, False, (0x77, 0x77, 0x77), space_after=10)
    total = 0
    for folder, subject in SUBJECTS:
        d0 = json.load(open(os.path.join(BANK, folder, "bank.json"), encoding="utf-8"))
        para(doc, "· %s：判断题 %d 道、选择题 %d 道（配图 %d 张）"
             % (folder, len(d0["judge"]), len(d0["choice"]),
                sum(1 for k in ("judge", "choice") for it in d0[k] if it.get("img"))),
             10.5, True, (0x8B, 0x1E, 0x1E), space_after=3)
    for folder, subject in SUBJECTS:
        doc.add_page_break()
        global SUBJ_DIR
        SUBJ_DIR = [folder]
        data = json.load(open(os.path.join(BANK, folder, "bank.json"), encoding="utf-8"))
        heading(doc, "%s（判断 %d 道 / 选择 %d 道）" % (folder, len(data["judge"]), len(data["choice"])), 1)
        heading(doc, "判断题", 2)
        for it in data["judge"]:
            render_judge(doc, it)
        heading(doc, "选择题", 2)
        for it in data["choice"]:
            render_choice(doc, it)
        total += len(data["judge"]) + len(data["choice"])
    doc.save(out_path)
    return total


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    total = 0
    for folder, subject in SUBJECTS:
        path = os.path.join(OUT, "%s题库预览.docx" % folder)
        n = build(folder, subject, path)
        total += n
        print("生成", path, n, "题")
    path = os.path.join(OUT, "全部题库预览合集.docx")
    n = build_combined(path)
    print("生成", path, n, "题")
    print("合计", total, "题")
