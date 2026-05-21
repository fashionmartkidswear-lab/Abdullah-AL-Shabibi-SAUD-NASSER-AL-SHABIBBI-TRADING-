import React, { useState, useEffect } from 'react';
import { collection, query, orderBy, onSnapshot, doc, deleteDoc, getDoc, limit, isOffline } from '../lib/firebase';
import { db } from '../lib/firebase';
import { Search, FileText, Printer, FileDown, Table, Trash2, Eye, X, Calendar, Truck, ShoppingBag } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { formatCurrency, formatDateTime, cn, handleFirestoreError, OperationType, amountToWords } from '../lib/utils';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

interface PurchaseItem {
  id: string;
  name: string;
  qty: number;
  price: number;
  total: number;
  unit: string;
  vatRate?: number;
  vatAmount?: number;
}

interface Purchase {
  id: string;
  purchaseNumber: string;
  date: string;
  supplierId: string;
  supplierName: string;
  items: PurchaseItem[];
  subtotal: number;
  vat: number;
  tax: number;
  discount: number;
  total: number;
  paymentType: 'cash' | 'credit';
  status: string;
  createdBy: string;
  createdAt: string;
}

export function PurchaseHistory() {
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [entities, setEntities] = useState<any[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedPurchase, setSelectedPurchase] = useState<Purchase | null>(null);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [settings, setSettings] = useState({
    companyName: 'IQ TRADE COMPANY',
    companyAddress: 'Distribution & Logistics Node',
    companyEmail: '',
    companyPhone: '',
    vatRate: 5
  });

  useEffect(() => {
    let unsubscribePurchases: (() => void) | null = null;
    let unsubscribeSuppliers: (() => void) | null = null;
    let intervalId: any = null;

    const fetchOfflineData = async () => {
      try {
        // Fetch suppliers
        const supRes = await fetch('/api/db/suppliers');
        if (supRes.ok) {
          const supData = await supRes.json();
          setEntities(supData);
        }
        
        // Fetch purchases
        const purRes = await fetch('/api/db/purchases?limit=500');
        if (purRes.ok) {
          const purData = await purRes.json() as Purchase[];
          const sortedData = purData.sort((a, b) => {
            const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
            const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
            return dateB - dateA;
          });
          setPurchases(sortedData);
        }
      } catch (err) {
        console.error("Offline fetch error:", err);
      }
    };

    if (isOffline()) {
      fetchOfflineData();
      intervalId = setInterval(fetchOfflineData, 3000);
    } else {
      const entQ = query(collection(db, 'suppliers'));
      unsubscribeSuppliers = onSnapshot(entQ, (snapshot) => {
        setEntities(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
      });

      const q = query(collection(db, 'purchases'), limit(500));
      unsubscribePurchases = onSnapshot(q, (snapshot) => {
        const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Purchase));
        const sortedData = data.sort((a, b) => {
          const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
          const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
          return dateB - dateA;
        });
        setPurchases(sortedData);
      }, (error) => {
        handleFirestoreError(error, OperationType.LIST, 'purchases');
      });
    }

    const fetchSettings = async () => {
      try {
        const docSnap = await getDoc(doc(db, 'settings', 'global'));
        if (docSnap.exists()) {
          const data = docSnap.data();
          setSettings({
            companyName: data.companyName || 'IQ TRADE COMPANY',
            companyAddress: data.companyAddress || 'Distribution & Logistics Node',
            companyEmail: data.companyEmail || '',
            companyPhone: data.companyPhone || '',
            vatRate: data.vatRate || 5
          });
        }
      } catch (error) {
        console.error("Error fetching settings:", error);
      }
    };
    fetchSettings();

    return () => {
      if (unsubscribeSuppliers) unsubscribeSuppliers();
      if (unsubscribePurchases) unsubscribePurchases();
      if (intervalId) clearInterval(intervalId);
    };
  }, []);

  const filteredPurchases = purchases.filter(p => 
    p.purchaseNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
    p.supplierName.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const confirmDelete = async () => {
    if (!deleteConfirmId) return;
    try {
      await deleteDoc(doc(db, 'purchases', deleteConfirmId));
      setDeleteConfirmId(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `purchases/${deleteConfirmId}`);
    }
  };

  const generatePDF = () => {
    if (!selectedPurchase) return;
    const doc = new jsPDF();
    const timestamp = formatDateTime(selectedPurchase.date);
    
    // Header Style
    doc.setFillColor(30, 80, 220); // Blue
    doc.rect(0, 0, 150, 40, 'F');
    doc.setFillColor(241, 245, 249); // Slate-100
    doc.rect(150, 0, 60, 40, 'F');
    
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(30, 41, 59);
    doc.text("PURCHASE VOUCHER", 175, 25, { align: 'center' });
    
    doc.setFontSize(22);
    doc.setTextColor(255, 255, 255);
    doc.text(settings.companyName, 20, 20);
    doc.setFontSize(8);
    doc.text(`TAX TIN: ${settings.companyName}`, 20, 28);

    doc.setFillColor(30, 80, 220);
    doc.rect(0, 40, 105, 10, 'F');
    doc.setTextColor(255, 255, 255);
    doc.text(`Voucher No: ${selectedPurchase.purchaseNumber}`, 14, 46.5);
    
    doc.setFillColor(241, 245, 249);
    doc.rect(105, 40, 105, 10, 'F');
    doc.setTextColor(71, 85, 105);
    doc.text(`Date: ${timestamp.split(',')[0]}`, 110, 46.5);

    // Supplier Info
    doc.setTextColor(30, 80, 220);
    doc.setFontSize(9);
    doc.setFont("helvetica", "bold");
    doc.text("PURCHASED FROM:", 14, 60);
    
    doc.setTextColor(20, 20, 20);
    doc.setFontSize(11);
    doc.text(selectedPurchase.supplierName.toUpperCase(), 14, 68);

    // Table
    autoTable(doc, {
      startY: 95,
      head: [['#', 'DESCRIPTION', 'BARCODE', 'CODE', 'UNIT', 'QTY', 'COST', 'VAT%', 'VAT_AMT', 'TOTAL']],
      body: selectedPurchase.items.map((item, idx) => [
        idx + 1,
        item.name.toUpperCase(),
        item.barcode || "---",
        item.itemCode || "---",
        item.unit.toUpperCase(),
        item.qty,
        item.price.toFixed(2),
        `${item.vatRate || 0}%`,
        (item.vatAmount || 0).toFixed(2),
        item.total.toFixed(2)
      ]),
      theme: 'grid',
      styles: { fontSize: 8, font: "helvetica", cellPadding: 3 },
      headStyles: { fillColor: [30, 80, 220], textColor: [255, 255, 255], fontStyle: 'bold' },
      columnStyles: {
        0: { cellWidth: 10 },
        1: { cellWidth: 'auto', fontStyle: 'bold' },
        2: { cellWidth: 20, halign: 'center' },
        3: { cellWidth: 15, halign: 'center' },
        4: { cellWidth: 10, halign: 'center' },
        5: { cellWidth: 10, halign: 'center' },
        6: { cellWidth: 15, halign: 'right' },
        7: { cellWidth: 10, halign: 'center' },
        8: { cellWidth: 15, halign: 'right' },
        9: { cellWidth: 20, halign: 'right' }
      }
    });

    const finalY = (doc as any).lastAutoTable.finalY + 10;
    doc.setFontSize(14);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(30, 80, 220);
    doc.text("GRAND TOTAL:", 130, finalY + 10);
    doc.text(`$ ${selectedPurchase.total.toFixed(3)}`, 196, finalY + 10, { align: 'right' });

    doc.save(`${selectedPurchase.purchaseNumber}.pdf`);
  };

  
    const getEntityInfo = (inv: any) => {
      const dbEntity = entities.find(e => e.id === inv.supplierId);
      return {
        name: inv.supplierName || (dbEntity ? dbEntity.name : '---'),
        address: inv.supplierAddress || (dbEntity ? dbEntity.address : '---'),
        phone: inv.supplierPhone || (dbEntity ? dbEntity.phone : '---'),
        tin: inv.supplierTin || (dbEntity ? dbEntity.tinNumber : '---')
      };
    };
  
  const exportToExcel = () => {
    if (!selectedPurchase) return;
    
    const headerData = [
      ["COMPANY NAME:", settings.companyName],
      ["TAX TIN:", settings.trn || '---'],
      ["PURCHASE NO:", selectedPurchase.purchaseNumber],
      ["DATE:", new Date(selectedPurchase.date).toLocaleString()],
      [],
      ["", "", "PURCHASE INVOICE"],
      [],
      ["SUPPLIER NAME:", getEntityInfo(selectedPurchase).name],
      ["SUPPLIER ADDR:", getEntityInfo(selectedPurchase).address],
      ["SUPPLIER TIN:", getEntityInfo(selectedPurchase).tin],
      [],
      ["S.NO.", "ITEM DESCRIPTION", "BARCODE", "ITEM_CODE", "UNIT", "QUANTITY", "COST", "VAT%", "VAT AMOUNT", "TOTAL"]
    ];

    const wsData = [...headerData];

    selectedPurchase.items.forEach((item: any, index: number) => {
      wsData.push([
        index + 1,
        item.name,
        item.barcode || "---",
        item.itemCode || "---",
        item.unit,
        item.qty,
        item.price,
        item.vatRate + '%',
        item.vatAmount,
        item.total
      ]);
    });

    wsData.push([]);
    wsData.push(["", "", "", "", "", "", "", "SUBTOTAL:", "", selectedPurchase.subTotal]);
    wsData.push(["", "", "", "", "", "", "", "TOTAL VAT:", "", selectedPurchase.vat]);
    wsData.push(["", "", "", "", "", "", "", "DISCOUNT:", "", selectedPurchase.discount]);
    wsData.push(["", "", "", "", "", "", "", "GRAND TOTAL:", "", selectedPurchase.total]);
    wsData.push([]);
    wsData.push([`AMOUNT IN WORDS ${amountToWords(selectedPurchase.total).toUpperCase()} ONLY`]);

    const ws = XLSX.utils.aoa_to_sheet(wsData);

    const wordsRowIndex = headerData.length + selectedPurchase.items.length + 6;

    ws['!merges'] = [
      { s: { r: 5, c: 2 }, e: { r: 5, c: 5 } }, // TITLE
      { s: { r: wordsRowIndex, c: 0 }, e: { r: wordsRowIndex, c: 7 } }
    ];

    ws['!cols'] = [
      { wch: 10 }, { wch: 40 }, { wch: 15 }, { wch: 15 }, { wch: 10 }, { wch: 10 }, { wch: 15 },
      { wch: 10 }, { wch: 15 }, { wch: 15 }
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Purchase Details");
    XLSX.writeFile(wb, `${selectedPurchase.purchaseNumber}.xlsx`);
  };

  return (
    <div className="h-full flex flex-col gap-6 p-6">
      <div className="flex justify-between items-end">
        <div>
          <h1 className="text-3xl font-bold tracking-tighter uppercase italic serif-italic">Inward Ledger</h1>
          <p className="text-xs font-bold opacity-40 uppercase tracking-widest mt-1">Historic Supply Chain Log</p>
        </div>
        <div className="relative w-96">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 opacity-30" size={16} />
          <input 
            type="text" 
            placeholder="Search by PUR# or Supplier Name..." 
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-3 bg-white border-2 border-high-ink text-xs font-bold focus:outline-none uppercase tracking-tight"
          />
        </div>
      </div>

      <div className="flex-1 bg-white border-t-2 border-high-ink overflow-hidden flex flex-col shadow-[10px_10px_0_0_rgba(20,20,20,0.05)]">
        <div className="flex-1 overflow-y-auto custom-scrollbar">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-high-pane">
              <tr className="border-b-2 border-high-ink">
                <th className="px-6 py-4 text-[10px] font-bold uppercase tracking-widest opacity-60">Voucher ID</th>
                <th className="px-6 py-4 text-[10px] font-bold uppercase tracking-widest opacity-60">Supplier Entity</th>
                <th className="px-6 py-4 text-[10px] font-bold uppercase tracking-widest opacity-60">Date Input</th>
                <th className="px-6 py-4 text-[10px] font-bold uppercase tracking-widest opacity-60">Total Cost</th>
                <th className="px-6 py-4 text-[10px] font-bold uppercase tracking-widest opacity-60">Method</th>
                <th className="px-6 py-4 text-[10px] font-bold uppercase tracking-widest opacity-60 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-high-line">
              {filteredPurchases.map((p) => (
                <tr key={p.id} className="hover:bg-black/5 transition-colors group">
                  <td className="px-6 py-4">
                    <span className="mono text-xs font-bold text-blue-700">{p.purchaseNumber}</span>
                  </td>
                  <td className="px-6 py-4 font-bold uppercase tracking-tight text-sm">{p.supplierName}</td>
                  <td className="px-6 py-4 mono text-xs font-bold opacity-60">{formatDateTime(p.date)}</td>
                  <td className="px-6 py-4 mono text-sm font-bold">{formatCurrency(p.total)}</td>
                  <td className="px-6 py-4 h-full">
                    <span className={cn("text-[9px] font-bold px-2 py-1 uppercase tracking-widest", p.paymentType === 'cash' ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700")}>
                      {p.paymentType}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-right">
                    <div className="flex justify-end gap-2">
                       <button onClick={() => { setSelectedPurchase(p); setIsPreviewOpen(true); }} className="p-2 bg-high-ink text-high-bg hover:invert transition-all shadow-sm"><Eye size={14}/></button>
                       <button onClick={() => setDeleteConfirmId(p.id)} className="p-2 bg-red-700 text-white hover:bg-red-600 transition-all shadow-sm"><Trash2 size={14} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <AnimatePresence>
        {deleteConfirmId && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-6">
            <div className="absolute inset-0 bg-high-ink/60 backdrop-blur-sm" onClick={() => setDeleteConfirmId(null)} />
            <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="relative w-full max-w-md bg-white border-2 border-high-ink p-8 shadow-2xl">
              <h3 className="text-xl font-bold uppercase italic serif-italic mb-2">Delete Voucher?</h3>
              <p className="text-xs font-bold opacity-60 uppercase mb-8 tracking-widest leading-relaxed">This record will be purged from the system archives permanently.</p>
              <div className="flex gap-4">
                <button onClick={() => setDeleteConfirmId(null)} className="flex-1 py-3 border-2 border-high-ink text-[10px] font-bold uppercase tracking-widest">Cancel</button>
                <button onClick={confirmDelete} className="flex-1 py-3 bg-red-700 text-white text-[10px] font-bold uppercase tracking-widest">Destroy</button>
              </div>
            </motion.div>
          </div>
        )}

        {isPreviewOpen && selectedPurchase && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-12">
            <div className="absolute inset-0 bg-high-ink/60 backdrop-blur-sm" onClick={() => setIsPreviewOpen(false)} />
            <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="relative w-full max-w-4xl h-full bg-white border-2 border-high-ink shadow-2xl overflow-hidden flex flex-col">
              <div className="p-4 bg-high-ink text-high-bg flex justify-between items-center">
                <div className="flex gap-4 items-center">
                  <h2 className="text-lg font-bold uppercase italic serif-italic">Archive View / {selectedPurchase.purchaseNumber}</h2>
                  <div className="flex gap-2">
                    <button onClick={() => window.print()} className="bg-white/10 p-1.5 rounded hover:bg-white/20"><Printer size={14}/></button>
                    <button onClick={generatePDF} className="bg-white/10 p-1.5 rounded hover:bg-white/20"><FileDown size={14}/></button>
                  </div>
                </div>
                <button onClick={() => setIsPreviewOpen(false)}><X size={20}/></button>
              </div>

              <div className="flex-1 overflow-y-auto p-12 bg-white" id="purchase-printable">
                <div className="flex justify-between items-start mb-12">
                  <div>
                    <h3 className="text-3xl font-black italic serif-italic text-blue-600 mb-1">{settings.companyName}</h3>
                    <p className="text-[10px] font-bold opacity-60 uppercase tracking-widest leading-tight w-64">{settings.companyAddress}</p>
                  </div>
                  <div className="text-right">
                    <h2 className="text-4xl font-black uppercase tracking-tighter opacity-10 leading-none">Purchase</h2>
                    <p className="text-xs font-bold mt-2">VOUCHER: <span className="text-blue-600 ml-1">{selectedPurchase.purchaseNumber}</span></p>
                    <p className="text-[10px] font-bold opacity-40 mt-1 uppercase">DATE: {formatDateTime(selectedPurchase.date)}</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-12 mb-12 border-y-2 border-slate-100 py-8">
                  <div>
                    <p className="text-[9px] font-black text-blue-600 uppercase tracking-widest mb-4">Supplier Identity:</p>
                    <h4 className="text-xl font-black uppercase text-high-ink mb-1">{selectedPurchase.supplierName}</h4>
                    <p className="text-xs font-bold opacity-60">Partner ID: #{selectedPurchase.supplierId.slice(0,8).toUpperCase()}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-[9px] font-black text-blue-600 uppercase tracking-widest mb-4">Order Physics:</p>
                    <div className="space-y-1">
                      <p className="text-xs font-bold italic">Settlement: <span className="uppercase text-blue-600">{selectedPurchase.paymentType}</span></p>
                      <p className="text-xs font-bold italic">Intake Node: US-CENTER-1</p>
                    </div>
                  </div>
                </div>

                <table className="w-full mb-12 border-collapse">
                  <thead>
                    <tr className="border-b-2 border-high-ink text-[10px] font-black uppercase tracking-widest text-[#141414]/40">
                      <th className="py-4 text-left">#</th>
                      <th className="py-4 text-left">Product Descriptor</th>
                      <th className="py-4 text-center">Unit</th>
                      <th className="py-4 text-center">Qty</th>
                      <th className="py-4 text-right">Unit Cost</th>
                      <th className="py-4 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedPurchase.items.map((item, idx) => (
                      <tr key={idx} className="text-xs font-bold">
                        <td className="py-4 opacity-20">{idx + 1}</td>
                        <td className="py-4 uppercase tracking-tighter">{item.name}</td>
                        <td className="py-4 text-center opacity-40">{item.unit}</td>
                        <td className="py-4 text-center mono">{item.qty}</td>
                        <td className="py-4 text-right mono">{formatCurrency(item.price)}</td>
                        <td className="py-4 text-right mono">{formatCurrency(item.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div className="flex justify-end pt-8 border-t-2 border-high-ink">
                  <div className="w-64 space-y-3">
                    <div className="flex justify-between text-[10px] font-bold opacity-40 uppercase tracking-widest">
                       <span>Taxable Sum</span>
                       <span className="mono">{formatCurrency(selectedPurchase.subtotal)}</span>
                    </div>
                    <div className="flex justify-between text-[10px] font-bold text-blue-600 uppercase tracking-widest">
                       <span>VAT Output</span>
                       <span className="mono">{formatCurrency(selectedPurchase.vat)}</span>
                    </div>
                    <div className="flex justify-between items-center bg-blue-600 text-white p-4 rounded-xl shadow-lg mt-6">
                       <span className="text-xs font-black uppercase tracking-[0.2em]">Net Total</span>
                       <span className="text-2xl font-black mono">{formatCurrency(selectedPurchase.total)}</span>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
