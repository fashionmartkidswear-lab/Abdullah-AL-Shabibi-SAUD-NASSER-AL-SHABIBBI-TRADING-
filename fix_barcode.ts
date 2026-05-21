import * as fs from 'fs';

const files = [
  'src/pages/InvoiceHistory.tsx',
  'src/pages/PurchaseHistory.tsx',
  'src/pages/Returns.tsx',
  'src/pages/PurchaseReturns.tsx'
];

for (const file of files) {
  let content = fs.readFileSync(file, 'utf-8');
  
  // 1. Excel headers
  if (content.includes('["S.NO.", "ITEM DESCRIPTION", "UNIT", "QUANTITY", "PRICE"')) {
    content = content.replace(
      '["S.NO.", "ITEM DESCRIPTION", "UNIT", "QUANTITY", "PRICE"',
      '["S.NO.", "ITEM DESCRIPTION", "BARCODE", "ITEM_CODE", "UNIT", "QUANTITY", "PRICE"'
    );
  }
  
  // Excel rows
  if (content.includes('item.name,\n      item.unit,\n      item.qty,\n      item.price,')) {
    content = content.replace(
      'item.name,\n      item.unit,\n      item.qty,\n      item.price,',
      'item.name,\n      item.barcode || "---",\n      item.itemCode || "---",\n      item.unit,\n      item.qty,\n      item.price,'
    );
  }

  // jsPDF head
  if (content.includes('head: [[\'#\', \'LINE_ITEM\', \'UNIT\', \'QTY\', \'PRICE\', \'VAT%\', \'VAT_AMT\', \'TOTAL\']],')) {
    content = content.replace(
      'head: [[\'#\', \'LINE_ITEM\', \'UNIT\', \'QTY\', \'PRICE\', \'VAT%\', \'VAT_AMT\', \'TOTAL\']],',
      'head: [[\'#\', \'LINE_ITEM\', \'BARCODE\', \'CODE\', \'UNIT\', \'QTY\', \'PRICE\', \'VAT%\', \'VAT_AMT\', \'TOTAL\']],'
    );
  }

  // jsPDF body
  if (content.includes('item.name.toUpperCase(),\n        item.unit.toUpperCase(),\n        item.qty,\n        item.price.toFixed(2),')) {
    content = content.replace(
      'item.name.toUpperCase(),\n        item.unit.toUpperCase(),\n        item.qty,\n        item.price.toFixed(2),',
      'item.name.toUpperCase(),\n        item.barcode || "---",\n        item.itemCode || "---",\n        item.unit.toUpperCase(),\n        item.qty,\n        item.price.toFixed(2),'
    );
  }

  // Excel wch config
  if (content.includes('{ wch: 10 }, { wch: 40 }, { wch: 10 }, { wch: 10 }, { wch: 15 }')) {
    content = content.replace(
      '{ wch: 10 }, { wch: 40 }, { wch: 10 }, { wch: 10 }, { wch: 15 }',
      '{ wch: 10 }, { wch: 40 }, { wch: 15 }, { wch: 15 }, { wch: 10 }, { wch: 10 }, { wch: 15 }'
    );
  }
  
  // UI Headers
  if (content.includes('<th className="py-4 px-4 text-[10px] font-black uppercase tracking-widest text-center">Unit</th>')) {
    content = content.replace(
      '<th className="py-4 px-4 text-[10px] font-black uppercase tracking-widest text-center">Unit</th>',
      '<th className="py-4 px-4 text-[10px] font-black uppercase tracking-widest text-center">Barcode</th>\n                          <th className="py-4 px-4 text-[10px] font-black uppercase tracking-widest text-center">Code</th>\n                          <th className="py-4 px-4 text-[10px] font-black uppercase tracking-widest text-center">Unit</th>'
    );
  }
  
  // UI Rows
  if (content.includes('<td className="py-4 px-4 text-center text-[10px] font-black text-blue-600/60 uppercase">{item.unit || \'PCS\'}</td>')) {
    content = content.replace(
      '<td className="py-4 px-4 text-center text-[10px] font-black text-blue-600/60 uppercase">{item.unit || \'PCS\'}</td>',
      '<td className="py-4 px-4 text-center mono text-[10px] font-bold text-high-ink/60">{item.barcode || "---"}</td>\n                            <td className="py-4 px-4 text-center mono text-[10px] font-bold text-high-ink/60">{item.itemCode || "---"}</td>\n                            <td className="py-4 px-4 text-center text-[10px] font-black text-blue-600/60 uppercase">{item.unit || \'PCS\'}</td>'
    );
  }
  
  // jsPDF cell width settings adjustment
  // Let's modify the columnStyles
  // previous columnStyles for 8 columns (0 to 7)
  // new will have 10 columns (0 to 9)
  // So:
  // 0: { cellWidth: 10 }, 
  // 1: { cellWidth: 'auto', fontStyle: 'bold' },
  // 2: { cellWidth: 15 } -> unit
  if (content.includes('2: { cellWidth: 15, halign: \'center\' },\n        3: { cellWidth: 15, halign: \'center\' },\n        4: { cellWidth: 20, halign: \'right\' },\n        5: { cellWidth: 12, halign: \'center\' },\n        6: { cellWidth: 20, halign: \'right\' },\n        7: { cellWidth: 25, halign: \'right\' }')) {
    content = content.replace(
      '2: { cellWidth: 15, halign: \'center\' },\n        3: { cellWidth: 15, halign: \'center\' },\n        4: { cellWidth: 20, halign: \'right\' },\n        5: { cellWidth: 12, halign: \'center\' },\n        6: { cellWidth: 20, halign: \'right\' },\n        7: { cellWidth: 25, halign: \'right\' }',
      '2: { cellWidth: 20, halign: \'center\' }, // barcode\n        3: { cellWidth: 15, halign: \'center\' }, // code\n        4: { cellWidth: 15, halign: \'center\' }, // unit\n        5: { cellWidth: 10, halign: \'center\' }, // qty\n        6: { cellWidth: 15, halign: \'right\' }, // price\n        7: { cellWidth: 10, halign: \'center\' }, // vat rate\n        8: { cellWidth: 15, halign: \'right\' }, // vat amt\n        9: { cellWidth: 20, halign: \'right\' } // total'
    );
  }
  
  fs.writeFileSync(file, content);
}
