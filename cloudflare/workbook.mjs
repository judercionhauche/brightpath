import {strToU8, zipSync} from 'fflate';

const spreadsheet = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const pkg = 'http://schemas.openxmlformats.org/package/2006/relationships';
const xml = value => String(value).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, '').replace(/[&<>]/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;'})[char]);

function cell(value, index, row) {
  const address = String.fromCharCode(65 + index) + row;
  if (row === 1) return `<c r="${address}" s="2" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
  if (typeof value === 'object') {
    return `<c r="${address}"${value.percent ? ' s="1"' : ''}><f>${xml(value.formula)}</f><v>${value.result}</v></c>`;
  }
  if (typeof value === 'number') return `<c r="${address}"><v>${value}</v></c>`;
  return `<c r="${address}" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
}

function sheet(rows, widths) {
  const columns = widths.map(([min, max, width]) => `<col min="${min}" max="${max}" width="${width}" customWidth="1"/>`).join('');
  const data = rows.map((values, index) => {
    const row = index + 1;
    return `<row r="${row}"${row === 1 ? ' ht="34" customHeight="1"' : ''}>${values.map((value, col) => cell(value, col, row)).join('')}</row>`;
  }).join('');
  const end = String.fromCharCode(64 + rows[0].length) + rows.length;
  return `<worksheet xmlns="${spreadsheet}"><sheetViews><sheetView workbookViewId="0"><pane xSplit="2" ySplit="1" topLeftCell="C2" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><cols>${columns}</cols><sheetData>${data}</sheetData><autoFilter ref="A1:${end}"/></worksheet>`;
}

export function workbook(rows, marks, site) {
  const keys = Object.keys(site.fields);
  const signups = [['Nº', ...keys.map(key => site.fields[key][0]), 'Grupo', 'Estado']];
  const attendance = [['Nº', 'Nome', ...site.lessons.map(day => day.slice(8) + '/' + day.slice(5, 7)), 'Presenças', '% de presença']];
  for (const row of rows) {
    signups.push([row.id, ...keys.map(key => row[key]), row.group || 'Sem grupo', row.status === 'dropped' ? 'Desistente' : 'Ativo']);
    const lessonMarks = site.lessons.map(day => marks.get(`${row.id}/${day}`) || '');
    const count = lessonMarks.filter(mark => mark === 'P').length;
    const position = attendance.length + 1;
    attendance.push([row.id, row.name, ...lessonMarks,
      {formula: `COUNTIF(C${position}:N${position},"P")`, result: count},
      {formula: `O${position}/${site.lessons.length}`, result: count / site.lessons.length, percent: true},
    ]);
  }
  const decl = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const files = {
    '[Content_Types].xml': `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Default Extension="xml" ContentType="application/xml"/>
      <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
      <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
      <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
      <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
    </Types>`,
    '_rels/.rels': `<Relationships xmlns="${pkg}"><Relationship Id="rId1" Type="${office}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<workbook xmlns="${spreadsheet}" xmlns:r="${office}"><sheets><sheet name="Inscrições" sheetId="1" r:id="rId1"/><sheet name="Presenças" sheetId="2" r:id="rId2"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${pkg}">
      <Relationship Id="rId1" Type="${office}/worksheet" Target="worksheets/sheet1.xml"/>
      <Relationship Id="rId2" Type="${office}/worksheet" Target="worksheets/sheet2.xml"/>
      <Relationship Id="rId3" Type="${office}/styles" Target="styles.xml"/>
    </Relationships>`,
    'xl/styles.xml': `<styleSheet xmlns="${spreadsheet}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF302219"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="9" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    'xl/worksheets/sheet1.xml': sheet(signups, [[1,1,7],[2,2,36],[3,8,26],[9,9,48],[10,11,16]]),
    'xl/worksheets/sheet2.xml': sheet(attendance, [[1,1,7],[2,2,36],[3,14,10],[15,16,20]]),
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([path, body]) => [path, strToU8(decl + body)])), {level: 0});
}
