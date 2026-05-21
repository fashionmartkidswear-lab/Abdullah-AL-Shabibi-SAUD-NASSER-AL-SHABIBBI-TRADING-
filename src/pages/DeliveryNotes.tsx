import React, { useState, useEffect } from 'react';
import { collection, query, orderBy, onSnapshot, doc, deleteDoc, updateDoc, getDoc } from '../lib/firebase';
import { db } from '../lib/firebase';
import { Search, FileText, Printer, FileDown, Table, Trash2, Eye, X, Calendar, User, ShoppingBag } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { formatCurrency, formatDateTime, cn, handleFirestoreError, OperationType, amountToWords } from '../lib/utils';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

interface InvoiceItem {
  id: string;
  name: string;
  qty: number;
  price: number;
  total: number;
  unit: string;
  vatRate?: number;
  vatAmount?: number;
}

interface Invoice {
  id: string;
  invoiceNumber: string;
  date: string;
  customerId: string;
  customerName: string;
  customerAddress?: string;
  customerPhone?: string;
  customerTin?: string;
  companyName?: string;
  companyAddress?: string;
  companyEmail?: string;
  companyPhone?: string;
  items: InvoiceItem[];
  subTotal: number;
  vat: number;
  tax: number;
  discount: number;
  total: number;
  paymentType: 'cash' | 'credit';
  status: string;
  createdBy: string;
  createdAt: string;
}

export function DeliveryNotes() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [entities, setEntities] = useState<any[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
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
    const entQ = query(collection(db, 'customers'));
    onSnapshot(entQ, (snapshot) => {
      setEntities(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });

    const q = query(collection(db, 'invoices'), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Invoice));
      setInvoices(data);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'invoices');
    });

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

    return () => unsubscribe();
  }, []);

  const filteredInvoices = invoices.filter(inv => 
    inv.invoiceNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
    inv.customerName.toLowerCase().includes(searchTerm.toLowerCase())
  );

  useEffect(() => {
    if (searchTerm.trim() !== '') {
      const exactMatch = invoices.find(inv => inv.invoiceNumber.toLowerCase() === searchTerm.toLowerCase().trim());
      if (exactMatch) {
        setSelectedInvoice(exactMatch);
        setIsPreviewOpen(true);
      }
    }
  }, [searchTerm, invoices]);

  const handleDelete = (id: string) => {
    setDeleteConfirmId(id);
  };

  const confirmDelete = async () => {
    if (!deleteConfirmId) return;
    try {
      await deleteDoc(doc(db, 'invoices', deleteConfirmId));
      setDeleteConfirmId(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `invoices/${deleteConfirmId}`);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  
    const getEntityInfo = (inv: any) => {
      const dbEntity = entities.find(e => e.id === inv.customerId);
      return {
        name: inv.customerName || (dbEntity ? dbEntity.name : '---'),
        address: inv.customerAddress || (dbEntity ? dbEntity.address : '---'),
        phone: inv.customerPhone || (dbEntity ? dbEntity.phone : '---'),
        tin: inv.customerTin || (dbEntity ? dbEntity.tinNumber : '---')
      };
    };
  
  const exportToExcel = () => {
    if (!selectedInvoice) return;
    
    // Header Info
    const headerData = [
      ["COMPANY NAME:", selectedInvoice.companyName || settings.companyName],
      ["TAX TIN:", settings.trn || '---'],
      ["INVOICE NO:", selectedInvoice.invoiceNumber],
      ["DATE:", new Date(selectedInvoice.date).toLocaleString()],
      [],
      ["", "", "DELIVERY NOTE"],
      [],
      ["CUSTOMER NAME:", selectedInvoice.customerName],
      ["CUSTOMER ADDR:", getEntityInfo(selectedInvoice).address],
      ["CUSTOMER TIN:", getEntityInfo(selectedInvoice).tin],
      [],
      ["S.NO.", "ITEM DESCRIPTION", "BARCODE", "ITEM_CODE", "UOM", "QTY"]
    ];

    // Item Data
    const itemRows = selectedInvoice.items.map((item, idx) => [
      idx + 1,
      item.name,
      item.barcode || "---",
      item.itemCode || "---",
      item.unit,
      item.qty
    ]);

    // Footer Info
    const totalQty = selectedInvoice.items.reduce((sum, item) => sum + item.qty, 0);
    const footerData = [
      [],
      ["", "", "", "TOTAL QTY:", totalQty]
    ];

    const finalData = [...headerData, ...itemRows, ...footerData];
    const ws = XLSX.utils.aoa_to_sheet(finalData);
    
    ws['!merges'] = [
      { s: { r: 5, c: 2 }, e: { r: 5, c: 5 } }, // SALES INVOICE title
      // Align company/customer values across a couple columns for cleanliness if needed, but not strictly required
    ];

    ws['!cols'] = [
      { wch: 10 }, { wch: 40 }, { wch: 20 }, { wch: 20 }, { wch: 15 }, { wch: 10 }
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Delivery Note");
    XLSX.writeFile(wb, `${selectedInvoice.invoiceNumber}.xlsx`);
  };

  const exportToPDF = () => {
    if (!selectedInvoice) return;
    
    const doc = new jsPDF();
    const timestamp = formatDateTime(selectedInvoice.date);
    
    // Header Style matching new professional design
    doc.setFillColor(30, 80, 220); // Blue
    doc.rect(0, 0, 150, 40, 'F');
    
    doc.setFillColor(241, 245, 249); // Slate-100
    doc.rect(150, 0, 60, 40, 'F');
    
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.setTextColor(30, 41, 59); // Slate-800
    doc.text("DELIVERY NOTE", 175, 25, { align: 'center' });
    
    doc.setFontSize(22);
    doc.setTextColor(255, 255, 255);
    doc.text(selectedInvoice.companyName || settings.companyName, 20, 20);
    doc.setFontSize(8);
    doc.text(`TAX TIN: ${selectedInvoice.customerTin || '---'}`, 20, 28);

    // Metadata bars
    doc.setFillColor(30, 80, 220);
    doc.rect(0, 40, 105, 10, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(10);
    doc.text(`Reference Inv: ${selectedInvoice.invoiceNumber}`, 14, 46.5);
    
    doc.setFillColor(241, 245, 249);
    doc.rect(105, 40, 105, 10, 'F');
    doc.setTextColor(71, 85, 105); // Slate-600
    doc.text(`Date: ${timestamp.split(',')[0]}`, 110, 46.5);

    doc.setTextColor(0, 0, 0);

    // Recipient & Details
    doc.setFontSize(9);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(30, 80, 220);
    doc.text("DELIVER TO:", 14, 60);
    
    doc.setTextColor(20, 20, 20);
    doc.setFontSize(11);
    
    const ent = getEntityInfo(selectedInvoice);
    doc.text(ent.name.toUpperCase(), 14, 68);
    
    doc.setFontSize(8);
    doc.setFont("helvetica", "normal");
    let currentY = 74;
    doc.text(`ADDRESS: ${ent.address}`, 14, currentY, { maxWidth: 85 });
    currentY += 5;
    if (ent.address && ent.address.length > 50) currentY += 4;
    
    doc.text(`MOBILE: ${ent.phone}`, 14, currentY);
    currentY += 5;
    doc.text(`VAT TIN: ${ent.tin}`, 14, currentY);
    

    // Right Column
    doc.setFont("helvetica", "bold");
    doc.setTextColor(30, 80, 220);
    doc.text("ACCOUNT DETAILS / FROM:", 115, 60);
    
    doc.setTextColor(20, 20, 20);
    doc.setFontSize(8);
    doc.setFont("helvetica", "normal");
    doc.text(`EMAIL: ${selectedInvoice.companyEmail || settings.companyEmail}`, 115, 68);
    doc.text(`CONTACT: ${selectedInvoice.companyPhone || settings.companyPhone}`, 115, 73);
    doc.text(`METHOD: ${selectedInvoice.paymentType.toUpperCase()} SETTLEMENT`, 115, 78);
    doc.text(`STATUS: ${selectedInvoice.status.toUpperCase()}`, 115, 83);
    
    // Table (Professional Style)
    autoTable(doc, {
      startY: 95,
      head: [['#', 'LINE_ITEM', 'BARCODE', 'ITEM_CODE', 'UOM', 'QTY']],
      body: selectedInvoice.items.map((item, idx) => [
        idx + 1,
        item.name.toUpperCase(),
        item.barcode || '---',
        item.itemCode || '---',
        item.unit.toUpperCase(),
        item.qty
      ]),
      theme: 'grid',
      styles: { fontSize: 8, font: "helvetica", cellPadding: 3 },
      headStyles: { fillColor: [30, 80, 220], textColor: [255, 255, 255], fontStyle: 'bold' },
      columnStyles: {
        0: { cellWidth: 10 },
        1: { cellWidth: 'auto', fontStyle: 'bold' },
        2: { cellWidth: 25, halign: 'center' },
        3: { cellWidth: 25, halign: 'center' },
        4: { cellWidth: 15, halign: 'center' },
        5: { cellWidth: 20, halign: 'center', fontStyle: 'bold' }
      }
    });
    
    // Totals Section
    const finalTableY = (doc as any).lastAutoTable.finalY + 10;
    
    doc.setFillColor(248, 250, 252); // Slate-50 background for totals
    doc.setDrawColor(226, 232, 240); // Slate-200 border
    doc.roundedRect(125, finalTableY - 2, 75, 45, 3, 3, 'FD');

    const totalQty = selectedInvoice.items.reduce((sum, item) => sum + item.qty, 0);
    
    // Signatures
    doc.setDrawColor(230, 230, 230);
    
    // Receiver
    doc.line(14, finalTableY + 50, 70, finalTableY + 50);
    doc.setFontSize(7);
    doc.text("Receiver Signature & Stamp", 42, finalTableY + 53, { align: 'center' });

    // Authorized
    doc.line(140, finalTableY + 60, 196, finalTableY + 60);
    doc.setFontSize(7);
    doc.text("Authorized Signature", 168, finalTableY + 63, { align: 'center' });

    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(100, 100, 100);
    doc.text("TOTAL QTY", 155, finalTableY + 20, { align: 'right' });
    doc.setFontSize(14);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(30, 80, 220);
    doc.text(totalQty.toString(), 196, finalTableY + 20, { align: 'right' });
    
    doc.save(`DeliveryNote_${selectedInvoice.invoiceNumber}.pdf`);
  };

  return (
    <div className="h-full flex flex-col gap-6 p-6">
      <div className="flex justify-between items-end">
        <div>
          <h1 className="text-3xl font-bold tracking-tighter uppercase italic serif-italic">Delivery Notes</h1>
          <p className="text-xs font-bold opacity-40 uppercase tracking-widest mt-1">Datamart of Historic Transactions</p>
        </div>
        <div className="relative w-96">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 opacity-30" size={16} />
          <input 
            type="text" 
            placeholder="Search by INV# or Customer Name..." 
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
                <th className="px-6 py-4 text-[10px] font-bold uppercase tracking-widest opacity-60">Source Inv ID</th>
                <th className="px-6 py-4 text-[10px] font-bold uppercase tracking-widest opacity-60">Customer Entity</th>
                <th className="px-6 py-4 text-[10px] font-bold uppercase tracking-widest opacity-60">Timestamp</th>
                <th className="px-6 py-4 text-[10px] font-bold uppercase tracking-widest opacity-60">Net Value</th>
                <th className="px-6 py-4 text-[10px] font-bold uppercase tracking-widest opacity-60">Settlement</th>
                <th className="px-6 py-4 text-[10px] font-bold uppercase tracking-widest opacity-60 text-right">Terminal Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-high-line">
              {filteredInvoices.map((inv) => (
                <tr key={inv.id} className="hover:bg-black/5 transition-colors group">
                  <td className="px-6 py-4">
                    <span className="mono text-xs font-bold text-blue-700">{inv.invoiceNumber}</span>
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex flex-col">
                      <span className="text-sm font-bold uppercase tracking-tight">{inv.customerName}</span>
                      <span className="text-[10px] mono opacity-40">#ID-{inv.customerId.slice(0,8).toUpperCase()}</span>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex flex-col">
                      <span className="mono text-xs font-bold">{formatDateTime(inv.date)}</span>
                      <span className="text-[10px] opacity-40 font-bold uppercase">UTC_TIMESTAMP</span>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <span className="mono text-sm font-bold">{formatCurrency(inv.total)}</span>
                  </td>
                  <td className="px-6 py-4">
                    <span className={cn(
                      "text-[10px] font-bold px-2 py-1 uppercase tracking-widest",
                      inv.paymentType === 'cash' ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"
                    )}>
                      {inv.paymentType}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-right">
                    <div className="flex justify-end gap-2">
                      <button 
                        onClick={() => { setSelectedInvoice(inv); setIsPreviewOpen(true); }}
                        className="p-2 bg-high-ink text-high-bg hover:invert transition-all cursor-pointer shadow-sm"
                      >
                        <Eye size={14} />
                      </button>
                      <button 
                        onClick={() => handleDelete(inv.id)}
                        className="p-2 bg-red-700 text-white hover:bg-red-600 transition-all cursor-pointer shadow-sm"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filteredInvoices.length === 0 && (
            <div className="p-20 text-center opacity-20">
              <FileText size={48} className="mx-auto mb-4" />
              <p className="mono text-xs font-bold uppercase tracking-widest">No matching vouchers found in archive</p>
            </div>
          )}
        </div>
      </div>

      <AnimatePresence>
        {deleteConfirmId && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setDeleteConfirmId(null)}
              className="absolute inset-0 bg-high-ink/60 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="relative w-full max-w-md bg-white border-2 border-high-ink p-8 shadow-[20px_20px_0_0_rgba(20,20,20,0.2)]"
            >
              <h3 className="text-2xl font-bold uppercase italic serif-italic mb-2">Confirm Destruction</h3>
              <p className="text-xs font-bold text-high-ink/60 uppercase tracking-widest mb-8">
                Are you sure you want to permanently delete this voucher? This action will remove the record from the ledger forever.
              </p>
              
              <div className="flex gap-4">
                <button 
                  onClick={() => setDeleteConfirmId(null)}
                  className="flex-1 py-3 border-2 border-high-ink text-[10px] font-bold uppercase tracking-widest hover:bg-high-pane transition-colors"
                >
                  Cancel
                </button>
                <button 
                  onClick={confirmDelete}
                  className="flex-1 py-3 bg-red-700 text-white text-[10px] font-bold uppercase tracking-widest shadow-[4px_4px_0_0_rgba(20,20,20,0.1)] hover:bg-red-600 transition-colors"
                >
                  Confirm Delete
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {isPreviewOpen && selectedInvoice && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-0 md:p-12 print:p-0">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsPreviewOpen(false)}
              className="absolute inset-0 bg-high-ink/60 backdrop-blur-sm print:hidden"
            />
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="relative w-full max-w-4xl h-full bg-white border-2 border-high-ink shadow-[20px_20px_0_0_rgba(20,20,20,0.2)] overflow-hidden flex flex-col print:border-none print:shadow-none"
            >
              <div className="p-4 bg-high-ink text-high-bg flex justify-between items-center print:hidden">
                <div className="flex items-center gap-4">
                  <h2 className="text-xl font-bold uppercase italic serif-italic">System Preview / Delivery Note {selectedInvoice.invoiceNumber}</h2>
                  <div className="flex gap-2">
                    <button onClick={handlePrint} className="flex items-center gap-2 bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-widest transition-all">
                      <Printer size={14} /> Print
                    </button>
                    <button onClick={exportToPDF} className="flex items-center gap-2 bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-widest transition-all">
                      <FileDown size={14} /> Save PDF
                    </button>
                    <button onClick={exportToExcel} className="flex items-center gap-2 bg-green-500/20 hover:bg-green-500/30 text-green-400 px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-widest transition-all">
                      <Table size={14} /> Excel
                    </button>
                  </div>
                </div>
                <button onClick={() => setIsPreviewOpen(false)} className="hover:rotate-90 transition-transform cursor-pointer p-2">
                  <X size={24} strokeWidth={3} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-12 print:p-0" id="invoice-printable">
                <div className="max-w-[800px] mx-auto">
                  {/* Modern Header Section */}
                  <div className="relative h-40 bg-white overflow-hidden flex shadow-lg">
                    <div className="w-[70%] bg-blue-600 p-8 flex flex-col justify-center text-white relative">
                      <div className="absolute top-0 right-0 w-20 h-full bg-blue-700 -skew-x-12 translate-x-10" />
                      <h3 className="text-4xl font-black tracking-tighter uppercase italic drop-shadow-md">{selectedInvoice.companyName || settings.companyName}</h3>
                      <p className="text-[10px] font-bold opacity-80 mt-1 uppercase tracking-widest">{selectedInvoice.companyAddress || settings.companyAddress}</p>
                      <div className="mt-4 flex gap-4 text-[10px] font-bold opacity-90 border-t border-white/20 pt-2">
                        <p>{selectedInvoice.companyEmail || settings.companyEmail}</p>
                        <p>{selectedInvoice.companyPhone || settings.companyPhone}</p>
                      </div>
                    </div>
                    <div className="flex-1 bg-slate-100 flex items-center justify-center relative">
                      <h2 className="text-xl font-black text-slate-200 absolute -right-4 -bottom-4 select-none uppercase tracking-tighter">Delivery Note</h2>
                      <div className="text-center relative z-10">
                        <span className="text-[10px] font-black tracking-[0.3em] text-blue-600 block mb-1">OFFICIAL</span>
                        <h4 className="text-lg font-black text-slate-800 tracking-tighter uppercase italic">Delivery Note</h4>
                      </div>
                    </div>
                  </div>

                  {/* Metadata Bar */}
                  <div className="flex h-12 border-b-2 border-high-ink">
                    <div className="w-[50%] bg-blue-600 flex items-center px-8 border-r border-white/10">
                      <p className="text-xs font-bold text-white uppercase tracking-widest">
                        Reference Inv: <span className="ml-2 font-black">{selectedInvoice.invoiceNumber}</span>
                      </p>
                    </div>
                    <div className="flex-1 bg-slate-100 flex items-center px-8">
                      <p className="text-xs font-bold text-slate-500 uppercase tracking-widest">
                        Date: <span className="ml-2 font-black text-slate-900">{formatDateTime(selectedInvoice.date).split(',')[0]}</span>
                      </p>
                    </div>
                  </div>

                  {/* Recipient & Details Section */}
                  <div className="grid grid-cols-2 gap-0 border-x-2 border-high-ink/5">
                    <div className="p-8 border-r border-high-ink/5 bg-blue-50/30">
                      <p className="text-[10px] font-black text-blue-600 uppercase tracking-widest mb-6 border-b border-blue-100 pb-2">Deliver To:</p>
                      <h5 className="text-2xl font-black uppercase text-high-ink mb-4">{getEntityInfo(selectedInvoice).name}</h5>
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
                          <p className="text-xs font-bold uppercase text-high-ink/80">{getEntityInfo(selectedInvoice).tin}</p>
                        </div>
                      </div>
                    </div>
                    <div className="p-8 bg-slate-50/50">
                      <p className="text-[10px] font-black text-blue-600 uppercase tracking-widest mb-6 border-b border-blue-100 pb-2">Account Meta:</p>
                      <div className="space-y-4">
                        <div className="flex justify-between items-center group">
                          <span className="text-[10px] font-bold text-slate-400 uppercase group-hover:text-blue-600 transition-colors">Payment Method</span>
                          <span className="text-xs font-black uppercase bg-white px-2 py-1 border border-slate-200 shadow-sm">{selectedInvoice.paymentType} Settlement</span>
                        </div>
                        <div className="flex justify-between items-center group">
                          <span className="text-[10px] font-bold text-slate-400 uppercase group-hover:text-blue-600 transition-colors">Digital Status</span>
                          <span className="text-xs font-black uppercase text-green-600 bg-green-50 px-2 py-1 rounded border border-green-100">{selectedInvoice.status.toUpperCase()}</span>
                        </div>
                        <div className="flex justify-between items-center group">
                          <span className="text-[10px] font-bold text-slate-400 uppercase group-hover:text-blue-600 transition-colors">Auth Reference</span>
                          <span className="text-[9px] mono font-bold opacity-30">#IQ-{selectedInvoice.id.slice(0,8).toUpperCase()}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-12 bg-white border-2 border-high-ink/5 rounded-2xl overflow-hidden shadow-sm">
                    <table className="w-full border-collapse">
                      <thead>
                        <tr className="bg-blue-600 text-white">
                          <th className="py-4 px-4 text-[10px] font-black uppercase tracking-widest text-left">#</th>
                          <th className="py-4 px-4 text-[10px] font-black uppercase tracking-widest text-left">Line_Item Description</th>
                          <th className="py-4 px-4 text-[10px] font-black uppercase tracking-widest text-center">Barcode</th>
                          <th className="py-4 px-4 text-[10px] font-black uppercase tracking-widest text-center">Item Code</th>
                          <th className="py-4 px-4 text-[10px] font-black uppercase tracking-widest text-center">UOM</th>
                          <th className="py-4 px-4 text-[10px] font-black uppercase tracking-widest text-center">Qty</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-high-line">
                        {selectedInvoice.items.map((item, idx) => (
                          <tr key={idx} className="hover:bg-blue-50/30 transition-colors">
                            <td className="py-4 px-4 mono text-[10px] font-bold opacity-30">{idx + 1}</td>
                            <td className="py-4 px-4">
                              <span className="text-xs font-black uppercase text-high-ink">{item.name}</span>
                            </td>
                            <td className="py-4 px-4 text-center mono text-xs font-black">{item.barcode || '---'}</td>
                            <td className="py-4 px-4 text-center mono text-xs font-black">{item.itemCode || '---'}</td>
                            <td className="py-4 px-4 text-center text-[10px] font-black text-blue-600/60 uppercase">{item.unit || 'PCS'}</td>
                            <td className="py-4 px-4 text-center mono text-sm font-black text-blue-600">{item.qty}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="grid grid-cols-2 gap-12 pt-12 items-end">
                    <div className="space-y-6">
                      <div className="flex gap-24 pt-12 pb-12">
                        <div className="flex-1 border-t border-high-ink/20 pt-4 flex flex-col items-center">
                          <div className="h-24" /> {/* Space for stamp */}
                          <p className="text-[10px] font-black uppercase opacity-40 text-center tracking-widest border border-dotted border-high-ink/20 px-4 py-2">Receiver Signature & Stamp</p>
                        </div>
                        <div className="flex-1 border-t border-high-ink/30 pt-4 relative flex flex-col items-center">
                          <div className="h-32" /> {/* More space for Authorized signature */}
                          <div className="absolute top-4 left-1/2 -translate-x-1/2 w-40 h-40 bg-blue-600/5 rounded-full flex items-center justify-center opacity-20 rotate-12 -z-10">
                            <p className="text-[10px] font-black text-blue-900 border-4 border-blue-900 p-2 rounded-full uppercase scale-150 opacity-20">Verified Ledger</p>
                          </div>
                          <p className="text-[11px] font-black uppercase text-center text-blue-600 tracking-[0.3em]">Authorized Signature</p>
                        </div>
                      </div>
                    </div>
                    <div className="bg-slate-100 p-8 rounded-3xl text-slate-900 border-2 border-slate-200 shadow-xl relative overflow-hidden">
                      <div className="absolute top-0 right-0 w-32 h-32 bg-blue-600/5 rounded-full -translate-y-16 translate-x-16" />
                      <div className="space-y-4 relative z-10">
                        <div className="border-t border-slate-200 pt-4 mt-2 flex justify-between items-center gap-8">
                          <span className="text-sm font-black uppercase tracking-[0.2em]">Total Quantity</span>
                          <span className="text-4xl font-black tracking-tighter text-blue-600">
                            {selectedInvoice.items.reduce((sum, item) => sum + item.qty, 0)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <style>{`
        @media print {
          @page { margin: 0; size: auto; }
          body { margin: 0; padding: 0; background: white !important; }
          
          /* Hide all content by default */
          body * {
            visibility: hidden !important;
          }
          
          /* Show only the targeted invoice and its descendants */
          #invoice-printable, #invoice-printable * {
            visibility: visible !important;
          }
          
          /* Ensure the target is positioned at the very top left */
          #invoice-printable {
            visibility: visible !important;
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            margin: 0 !important;
            padding: 1cm !important;
            display: block !important;
            background: white !important;
            z-index: 9999 !important;
          }

          .print\\:hidden {
            display: none !important;
            visibility: hidden !important;
          }
        }
      `}</style>
    </div>
  );
}
