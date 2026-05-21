import * as fs from 'fs';

const files = [
  'src/pages/InvoiceHistory.tsx',
  'src/pages/PurchaseHistory.tsx',
  'src/pages/Returns.tsx',
  'src/pages/PurchaseReturns.tsx',
  'src/pages/DeliveryNotes.tsx'
];

for (const file of files) {
  let content = fs.readFileSync(file, 'utf-8');
  
  const isPurchase = file.includes('Purchase');
  const collectionName = isPurchase ? 'suppliers' : 'customers';
  const entityIdField = isPurchase ? 'supplierId' : 'customerId';
  const nameField = isPurchase ? 'supplierName' : 'customerName';
  const addressField = isPurchase ? 'supplierAddress' : 'customerAddress';
  const phoneField = isPurchase ? 'supplierPhone' : 'customerPhone';
  const tinField = isPurchase ? 'supplierTin' : 'customerTin';
  const EntityType = isPurchase ? 'Supplier' : 'Customer';

  // State
  if (!content.includes('const [entities, setEntities] = useState<any[]>([])')) {
    content = content.replace(
      "const [invoices, setInvoices] = useState(",
      `const [entities, setEntities] = useState<any[]>([]);\n  const [invoices, setInvoices] = useState(`
    );
  }

  // Effect
  if (content.includes(`collection(db, 'invoices')`) && !content.includes(`collection(db, '${collectionName}')`)) {
    content = content.replace(
      `const q = query(collection(db, 'invoices'), orderBy('createdAt', 'desc'));`,
      `const entQ = query(collection(db, '${collectionName}'));
    onSnapshot(entQ, (snapshot) => {
      setEntities(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });

    const q = query(collection(db, 'invoices'), orderBy('createdAt', 'desc'));`
    );
  }

  // Pre-calculate address/phone/tin logic inside render/functions
  const logicBlock = `
    const getEntityInfo = (inv: any) => {
      const dbEntity = entities.find(e => e.id === inv.${entityIdField});
      return {
        name: inv.${nameField} || (dbEntity ? dbEntity.name : '---'),
        address: inv.${addressField} || (dbEntity ? dbEntity.address : '---'),
        phone: inv.${phoneField} || (dbEntity ? dbEntity.phone : '---'),
        tin: inv.${tinField} || (dbEntity ? dbEntity.tinNumber : '---')
      };
    };
  `;

  if (!content.includes('const getEntityInfo =')) {
    content = content.replace(
      "const exportToExcel =",
      `${logicBlock}\n  const exportToExcel =`
    );
  }

  // Replace usage in exportToExcel
  content = content.replace(
    new RegExp(`\\["${EntityType.toUpperCase()} ADDR:", selectedInvoice.${addressField} \\|\\| '---'\\]`, 'g'),
    `["${EntityType.toUpperCase()} ADDR:", getEntityInfo(selectedInvoice).address]`
  );
  content = content.replace(
    new RegExp(`\\["${EntityType.toUpperCase()} TIN:", selectedInvoice.${tinField} \\|\\| '---'\\]`, 'g'),
    `["${EntityType.toUpperCase()} TIN:", getEntityInfo(selectedInvoice).tin]`
  );

  // Replace usage in exportToPDF
  content = content.replace(
    new RegExp(`doc\\.text\\(selectedInvoice\\.${nameField}\\.toUpperCase\\(\\), 14, 68\\);\\n\\s*doc\\.setFontSize\\(8\\);\\n\\s*doc\\.setFont\\("helvetica", "normal"\\);\\n\\s*let currentY = 74;\\n\\s*doc\\.text\\(\`ADDRESS: \\$\\{selectedInvoice\\.${addressField} \\|\\| '---'\\}\`, 14, currentY, \\{ maxWidth: 85 \\}\\);\\n\\s*currentY \\+= 5;\\n\\s*if \\(selectedInvoice\\.${addressField} && selectedInvoice\\.${addressField}\\.length > 50\\) currentY \\+= 4;\\n\\s*doc\\.text\\(\`MOBILE: \\$\\{selectedInvoice\\.${phoneField} \\|\\| '---'\\}\`, 14, currentY\\);\\n\\s*currentY \\+= 5;\\n\\s*doc\\.text\\(\`VAT TIN: \\$\\{selectedInvoice\\.${tinField} \\|\\| '---'\\}\`, 14, currentY\\);`, 'g'),
    `
    const ent = getEntityInfo(selectedInvoice);
    doc.text(ent.name.toUpperCase(), 14, 68);
    
    doc.setFontSize(8);
    doc.setFont("helvetica", "normal");
    let currentY = 74;
    doc.text(\`ADDRESS: \${ent.address}\`, 14, currentY, { maxWidth: 85 });
    currentY += 5;
    if (ent.address && ent.address.length > 50) currentY += 4;
    
    doc.text(\`MOBILE: \${ent.phone}\`, 14, currentY);
    currentY += 5;
    doc.text(\`VAT TIN: \${ent.tin}\`, 14, currentY);
    `
  );
  
  // also handle Returns where ADDRESS replaces:
  content = content.replace(
    new RegExp(`doc\\.text\\(selectedInvoice\\.${nameField}\\.toUpperCase\\(\\), 14, 68\\);\\s*doc\\.setFontSize\\(8\\);\\s*doc\\.setFont\\("helvetica", "normal"\\);\\s*doc\\.text\\(\`ADDRESS: \\$\\{selectedInvoice\\.${addressField} \\|\\| '---'\\}\`, 14, 74, \\{ maxWidth: 80 \\}\\);\\s*doc\\.text\\(\`MOBILE: \\$\\{selectedInvoice\\.${phoneField} \\|\\| '---'\\}\`, 14, 84\\);\\s*doc\\.text\\(\`VAT TIN: \\$\\{selectedInvoice\\.${tinField} \\|\\| '---'\\}\`, 14, 89\\);`, 'gm'),
    `
    const ent = getEntityInfo(selectedInvoice);
    doc.text(ent.name.toUpperCase(), 14, 68);
    doc.setFontSize(8);
    doc.setFont("helvetica", "normal");
    let currentY = 74;
    doc.text(\`ADDRESS: \${ent.address}\`, 14, currentY, { maxWidth: 80 });
    currentY += 5;
    if (ent.address && ent.address.length > 50) currentY += 4;
    doc.text(\`MOBILE: \${ent.phone}\`, 14, currentY);
    currentY += 5;
    doc.text(\`VAT TIN: \${ent.tin}\`, 14, currentY);
    `
  );

  // Replace usage in UI
  content = content.replace(
    new RegExp(`<h5 className="text-2xl font-black uppercase text-high-ink mb-4">\\{selectedInvoice\\.${nameField}\\}<\\/h5>\\s*<div className="space-y-2">\\s*<div className="flex items-start gap-2">\\s*<span className="text-\\[9px\\] font-black text-blue-600/60 uppercase">Add:<\\/span>\\s*<p className="text-xs font-bold uppercase text-high-ink/80 leading-relaxed">\\{selectedInvoice\\.${addressField} \\|\\| '---'\\}<\\/p>\\s*<\\/div>\\s*<div className="flex items-center gap-2">\\s*<span className="text-\\[9px\\] font-black text-blue-600/60 uppercase">Mob:<\\/span>\\s*<p className="text-xs font-bold uppercase text-high-ink/80">\\{selectedInvoice\\.${phoneField} \\|\\| '---'\\}<\\/p>\\s*<\\/div>\\s*<div className="flex items-center gap-2">\\s*<span className="text-\\[9px\\] font-black text-blue-600/60 uppercase">VAT:<\\/span>\\s*<p className="text-xs font-bold uppercase text-high-ink/80">\\{selectedInvoice\\.${tinField} \\|\\| '---'\\}<\\/p>`, 'g'),
    `<h5 className="text-2xl font-black uppercase text-high-ink mb-4">{getEntityInfo(selectedInvoice).name}</h5>
                      <div className="space-y-2">
                        <div className="flex items-start gap-2">
                          <span className="text-[9px] font-black text-blue-600/60 uppercase">Add:</span>
                          <p className="text-xs font-bold uppercase text-high-ink/80 leading-relaxed">{getEntityInfo(selectedInvoice).address}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[9px] font-black text-blue-600/60 uppercase">Mob:</span>
                          <p className="text-xs font-bold uppercase text-high-ink/80">{getEntityInfo(selectedInvoice).phone}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[9px] font-black text-blue-600/60 uppercase">VAT:</span>
                          <p className="text-xs font-bold uppercase text-high-ink/80">{getEntityInfo(selectedInvoice).tin}</p>`
  );

  fs.writeFileSync(file, content);
}
