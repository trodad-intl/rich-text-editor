/**
 * Synthetic documents for the headless entry's tests: HTML as an app might
 * have stored it, and one small .docx with the common formatting in it.
 */
import { para, PNG_1PX, run, type DocxParts } from "./docx";

const PICTURE = `data:image/png;base64,${PNG_1PX}`;

export const HTML_SAMPLES: Record<string, string> = {
  formatting:
    `<p style="text-align:center"><strong>Bold</strong> <em>italic</em> <u>underlined</u> <s>struck</s></p>` +
    `<p><span style="font-size:14pt;color:#c00000;font-family:Georgia, serif">Sized and coloured</span></p>` +
    `<p style="text-align:right"><span style="background-color:yellow">Highlighted</span> x<sub>2</sub> y<sup>3</sup></p>` +
    `<h1>Heading one</h1><h2>Heading two</h2><blockquote>Quoted</blockquote>`,

  lists:
    `<ul><li>First</li><li>Second<ul style="list-style-type:square"><li>Nested</li></ul></li></ul>` +
    `<ol start="3" type="a"><li>Third</li><li>Fourth</li></ol>`,

  table:
    `<table style="border-collapse:collapse;width:100%"><colgroup><col width="120"><col width="240"></colgroup>` +
    `<tr><th style="background:#d9e2f3;border:1px solid #000;padding:2px 5px">Name</th><th style="border:1px solid #000">Value</th></tr>` +
    `<tr><td style="border:1px solid #000;vertical-align:top" align="center">A</td><td style="border:none">1.5</td></tr>` +
    `<tr><td colspan="2">Spans both</td></tr></table>`,

  legacy:
    `<p align="center"><font color="#ff0000" size="4"><b>Centred red</b></font></p>` +
    `<center>Old centre</center><div style="font-size:9pt"><p>Inherited size</p></div>`,

  whitespace: `<p>Name\t\tValue</p><p>Four    spaces</p><p><br></p><p>After a blank line</p>`,

  picture: `<p>Before <img src="${PICTURE}" width="40" style="width:40px"> after</p><p><a href="https://example.com/x">A link</a></p>`,

  officeStyleBlock:
    `<html><head><meta name="generator" content="Microsoft Word 15"><style><!-- p.MsoNormal { font-size: 11pt; font-family: Calibri; color: #1f3864; margin: 0in; } --></style></head>` +
    `<body><p class="MsoNormal" style="line-height:150%">Styled by class</p><p class="MsoNormal"><span style="mso-tab-count:1">\u00a0\u00a0\u00a0 </span>Tabbed</p></body></html>`,

  inlineOnly: `Plain <b>text</b> with no block`,
};

const BORDER = ["top", "left", "bottom", "right", "insideH", "insideV"]
  .map((side) => `<w:${side} w:val="single" w:sz="4" w:color="auto"/>`)
  .join("");

const cell = (text: string, tcPr = "", rPr = "") =>
  `<w:tc>${tcPr ? `<w:tcPr>${tcPr}</w:tcPr>` : ""}${para(run(text, rPr))}</w:tc>`;

const PICTURE_RUN =
  `<w:r><w:drawing><wp:inline><wp:extent cx="952500" cy="476250"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
  `<pic:pic><pic:blipFill><a:blip r:embed="rIdImg"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;

const listItem = (text: string, numId: number) =>
  para(run(text), `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${numId}"/></w:numPr>`);

export const SAMPLE_DOCX: DocxParts = {
  styles:
    `<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults>` +
    `<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:tblPr><w:tblBorders>${BORDER}</w:tblBorders></w:tblPr></w:style>`,
  numbering:
    `<w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="\u2022"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum>` +
    `<w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum>` +
    `<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>`,
  body:
    para(run("Sample Title", `<w:b/><w:color w:val="C00000"/><w:sz w:val="32"/>`), `<w:jc w:val="center"/>`) +
    para(
      run("Plain, ") +
        run("italic", `<w:i/>`) +
        run(", ") +
        run("underlined", `<w:u w:val="single"/>`) +
        run(" and ") +
        run("all three", `<w:b/><w:i/><w:u w:val="single"/>`)
    ) +
    para(run("Right aligned in Times", `<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="24"/>`), `<w:jc w:val="right"/>`) +
    para(run("Name\tValue")) +
    listItem("First bullet", 1) +
    listItem("Second bullet", 1) +
    listItem("First step", 2) +
    listItem("Second step", 2) +
    `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/></w:tblPr><w:tblGrid><w:gridCol w:w="2000"/><w:gridCol w:w="3000"/></w:tblGrid>` +
    `<w:tr>${cell("Test", `<w:shd w:val="clear" w:color="auto" w:fill="D9E2F3"/>`, `<w:b/>`)}${cell("Result", `<w:shd w:val="clear" w:color="auto" w:fill="D9E2F3"/>`, `<w:b/>`)}</w:tr>` +
    `<w:tr>${cell("Alpha")}${cell("Within limits")}</w:tr>` +
    `<w:tr>${cell("Merged across", `<w:gridSpan w:val="2"/>`)}</w:tr></w:tbl>` +
    para(run("A picture: ") + PICTURE_RUN + run(" inline.")),
  rels: [["rIdImg", "image", "media/image1.png"]],
  media: { "media/image1.png": PNG_1PX },
};
