import React, { useState, useEffect, useRef } from 'react';
import { collection, onSnapshot, addDoc, query, orderBy, writeBatch, doc, getDocs, where, getDoc, limit } from '../lib/firebase';
import { db } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { Plus, Trash2, Save, X, Search, FileText, User, ShoppingBag, Receipt, Calculator, Printer, FileDown, Table, History, Send, CheckCircle, XCircle, ArrowRightLeft } from 'lucide-react';
import { formatCurrency, cn, handleFirestoreError, OperationType, amountToWords } from '../lib/utils';
import { motion, AnimatePresence } from 'motion/react';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

interface Customer { 
    id: string; 
    name: string; 
    currentBalance: number; 
    phone?: string;
    email?: string;
    address?: string;
    tinNumber?: string;
}
interface Item { id: string; name: string; nameAr?: string; code: string; salePrice: number; currentStock: number; unit: string; }
interface QuotationItem { 
  id: string; 
  name: string; 
  nameAr?: string; 
  qty: number; 
  price: number; 
  total: number; 
  unit: string; 
  vatRate: number;
  vatAmount: number;
}

export function Quotations() {
  const { user } = useAuth();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [partnerType, setPartnerType] = useState<'customer' | 'supplier'>('customer');
  const [items, setItems] = useState<Item[]>([]);
  
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [quotationItems, setQuotationItems] = useState<QuotationItem[]>([]);
  const [discount, setDiscount] = useState(0);
  const [tax, setTax] = useState(0);
  const [useVat, setUseVat] = useState(true);
  const [vatRate, setVatRate] = useState(5);
  
  const [itemSearch, setItemSearch] = useState('');
  const [customerSearch, setCustomerSearch] = useState('');
  const [allQuotations, setAllQuotations] = useState<any[]>([]);
  const [quotationSearchQuery, setQuotationSearchQuery] = useState('');
  const [showQuotationResults, setShowQuotationResults] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [originalData, setOriginalData] = useState<any>(null);
  
  const [showItemResults, setShowItemResults] = useState(false);
  const [showCustResults, setShowCustResults] = useState(false);
  
  const [custResultIndex, setCustResultIndex] = useState(0);
  const [itemResultIndex, setItemResultIndex] = useState(0);

  const qtyInputRef = useRef<HTMLInputElement>(null);
  const itemSearchRef = useRef<HTMLInputElement>(null);

  const [settings, setSettings] = useState({
    companyName: 'IQ TRADE COMPANY',
    companyAddress: 'Distribution & Logistics Node',
    companyEmail: '',
    companyPhone: '',
    companyTin: '',
    vatRate: 5,
    lastQuotationNumber: 1000
  });

  useEffect(() => {
    const qC = query(collection(db, 'customers'), orderBy('name'));
    const unsubscribeC = onSnapshot(qC, (s) => setCustomers(s.docs.map(d => ({ id: d.id, ...d.data() } as Customer))), (error) => {
      handleFirestoreError(error, OperationType.LIST, 'customers');
    });
    
    const qS_list = query(collection(db, 'suppliers'), orderBy('name'));
    const unsubscribeS_list = onSnapshot(qS_list, (s) => setSuppliers(s.docs.map(d => ({ id: d.id, ...d.data() }))), (error) => {
      handleFirestoreError(error, OperationType.LIST, 'suppliers');
    });
    
    const qI = query(collection(db, 'items'), orderBy('name'));
    const unsubscribeI = onSnapshot(qI, (s) => setItems(s.docs.map(d => ({ id: d.id, ...d.data() } as Item))), (error) => {
      handleFirestoreError(error, OperationType.LIST, 'items');
    });

    const unsubscribeS = onSnapshot(doc(db, 'settings', 'global'), (s) => {
      if (s.exists()) {
        const data = s.data();
        setSettings({
          companyName: data.companyName || 'IQ TRADE COMPANY',
          companyAddress: data.companyAddress || 'Distribution & Logistics Node',
          companyEmail: data.companyEmail || '',
          companyPhone: data.companyPhone || '',
          companyTin: data.companyTin || '',
          vatRate: data.vatRate || 5,
          lastQuotationNumber: data.lastQuotationNumber || 1000
        });
        setVatRate(data.vatRate || 5);
      }
    });

    const qQuotations = query(collection(db, 'quotations'), orderBy('createdAt', 'desc'), limit(300));
    const unsubscribeQuotations = onSnapshot(qQuotations, (snapshot) => {
      setAllQuotations(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });

    return () => { unsubscribeC(); unsubscribeS_list(); unsubscribeI(); unsubscribeS(); unsubscribeQuotations(); };
  }, []);

  const subtotal = quotationItems.reduce((sum, item) => sum + (item.price * item.qty), 0);
  const totalVat = useVat ? quotationItems.reduce((sum, item) => sum + item.vatAmount, 0) : 0;
  const total = subtotal + totalVat + tax - discount;

  const currentPartners = partnerType === 'customer' ? customers : suppliers;
  const filteredPartners = currentPartners.filter(c => (c.name || '').toLowerCase().includes(customerSearch.toLowerCase()));
  const filteredItems = items.filter(i => {
    const itemData = i as any;
    return itemData.name.toLowerCase().includes(itemSearch.toLowerCase()) || 
           itemData.code.includes(itemSearch) || 
           (itemData.barcode && itemData.barcode.includes(itemSearch));
  });

  const addItem = (item: Item) => {
    const itemData = item as any;
    const rate = itemData.vatRate !== undefined ? itemData.vatRate : 5;
    const existing = quotationItems.find(i => i.id === item.id);
    
    if (existing) {
      const newQty = existing.qty + 1;
      const rowSubtotal = newQty * existing.price;
      const rowVat = rowSubtotal * (existing.vatRate / 100);
      setQuotationItems(quotationItems.map(i => i.id === item.id ? { 
        ...i, 
        qty: newQty, 
        total: rowSubtotal + rowVat,
        vatAmount: rowVat 
      } : i));
    } else {
      const rowSubtotal = item.salePrice;
      const rowVat = rowSubtotal * (rate / 100);
      const newItem: QuotationItem = { 
        id: item.id, 
        name: item.name, 
        qty: 1, 
        price: item.salePrice, 
        total: rowSubtotal + rowVat, 
        unit: item.unit,
        vatRate: rate,
        vatAmount: rowVat
      };
      if (item.nameAr) newItem.nameAr = item.nameAr;
      setQuotationItems([...quotationItems, newItem]);
    }
    setItemSearch('');
    setShowItemResults(false);
    setItemResultIndex(0);
    
    setTimeout(() => {
      qtyInputRef.current?.focus();
      qtyInputRef.current?.select();
    }, 10);
  };

  const updateQty = (id: string, qty: number) => {
    if (qty <= 0) return removeItem(id);
    setQuotationItems(quotationItems.map(i => {
      if (i.id === id) {
        const rowSubtotal = qty * i.price;
        const rowVat = rowSubtotal * (i.vatRate / 100);
        return { ...i, qty, total: rowSubtotal + rowVat, vatAmount: rowVat };
      }
      return i;
    }));
  };

  const removeItem = (id: string) => setQuotationItems(quotationItems.filter(i => i.id !== id));

  const handleCustKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      setCustResultIndex(prev => (prev < filteredPartners.length - 1 ? prev + 1 : prev));
    } else if (e.key === 'ArrowUp') {
      setCustResultIndex(prev => (prev > 0 ? prev - 1 : prev));
    } else if (e.key === 'Enter' && filteredPartners[custResultIndex]) {
      const c = filteredPartners[custResultIndex];
      setSelectedCustomer(c as Customer);
      setShowCustResults(false);
      setCustomerSearch('');
      itemSearchRef.current?.focus();
    }
  };

  const handleItemKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      setItemResultIndex(prev => (prev < filteredItems.length - 1 ? prev + 1 : prev));
    } else if (e.key === 'ArrowUp') {
      setItemResultIndex(prev => (prev > 0 ? prev - 1 : prev));
    } else if (e.key === 'Enter' && filteredItems[itemResultIndex]) {
      addItem(filteredItems[itemResultIndex]);
    }
  };

  const handleQtyKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      itemSearchRef.current?.focus();
    }
  };

  const loadQuotation = (q: any) => {
    const customer = customers.find(c => c.id === q.customerId);
    setSelectedCustomer(customer || { id: q.customerId, name: q.customerName, currentBalance: 0 } as Customer);
    setQuotationItems(q.items);
    setDiscount(q.discount || 0);
    setTax(q.tax || 0);
    setUseVat(q.useVat !== undefined ? q.useVat : true);
    setIsEditing(true);
    setEditingId(q.id);
    setOriginalData(q);
    setShowQuotationResults(false);
    setQuotationSearchQuery('');
  };

  const saveQuotation = async (status: string = 'sent') => {
    if (!selectedCustomer) return alert('Select a customer first.');
    if (quotationItems.length === 0) return alert('Quotation is empty.');

    try {
      const batch = writeBatch(db);
      const timestamp = new Date().toISOString();
      const qRef = isEditing ? doc(db, 'quotations', editingId!) : doc(collection(db, 'quotations'));
      
      let qNum = isEditing ? originalData.quotationNumber : `QTN-${settings.lastQuotationNumber + 1}`;

      batch.set(qRef, {
        quotationNumber: qNum,
        date: timestamp,
        customerId: selectedCustomer.id,
        customerName: selectedCustomer.name,
        items: quotationItems,
        subTotal: subtotal,
        tax,
        discount,
        total,
        status,
        useVat,
        vatRate,
        createdBy: user?.uid,
        createdAt: isEditing ? originalData.createdAt : timestamp,
        updatedAt: timestamp
      }, { merge: true });

      if (!isEditing) {
        batch.set(doc(db, 'settings', 'global'), { lastQuotationNumber: settings.lastQuotationNumber + 1 }, { merge: true });
      }

      await batch.commit();
      alert(`Quotation ${qNum} saved as ${status}.`);
      resetForm();
    } catch (error) {
      console.error(error);
      alert('Draft Save Failed: System was unable to commit the quotation fragment.');
      handleFirestoreError(error, OperationType.WRITE, 'quotations/save');
    }
  };

  const convertToInvoice = async () => {
    if (!isEditing || !editingId) return alert('Load a quotation first.');
    if (originalData.status === 'converted') return alert('Already converted to invoice.');

    try {
      const batch = writeBatch(db);
      const timestamp = new Date().toISOString();
      
      // Get next invoice number
      const settingsSnap = await getDoc(doc(db, 'settings', 'global'));
      let lastInvNum = settingsSnap.data()?.lastInvoiceNumber || 703276;
      const nextInvNum = lastInvNum + 1;
      const invNumber = `INV-${nextInvNum}`;
      
      // Create Invoice
      const invRef = doc(collection(db, 'invoices'));
      batch.set(invRef, {
        invoiceNumber: invNumber,
        date: timestamp,
        customerId: selectedCustomer!.id,
        customerName: selectedCustomer!.name,
        items: quotationItems,
        subTotal: subtotal,
        vat: totalVat,
        tax,
        discount,
        total,
        paymentType: 'cash',
        status: 'paid',
        createdBy: user?.uid,
        createdAt: timestamp,
        fromQuotationId: editingId,
        fromQuotationNumber: originalData.quotationNumber
      });

      // Update Quotation Status
      batch.update(doc(db, 'quotations', editingId), { 
        status: 'converted', 
        convertedInvoiceId: invRef.id 
      });

      // Update Stock
      for (const item of quotationItems) {
        const itemRef = doc(db, 'items', item.id);
        const itemDoc = await getDoc(itemRef);
        if (itemDoc.exists()) {
          batch.update(itemRef, { currentStock: (itemDoc.data().currentStock || 0) - item.qty });
        }
      }

      // Update settings
      batch.update(doc(db, 'settings', 'global'), { lastInvoiceNumber: nextInvNum });

      await batch.commit();
      alert(`Successfully converted ${originalData.quotationNumber} to Invoice ${invNumber}`);
      resetForm();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'quotations/convert');
    }
  };

  const resetForm = () => {
    setSelectedCustomer(null);
    setQuotationItems([]);
    setDiscount(0);
    setTax(0);
    setUseVat(true);
    setIsEditing(false);
    setEditingId(null);
    setOriginalData(null);
  };

  const generatePDF = (shouldPrint = false) => {
    if (quotationItems.length === 0) return alert('Cannot export empty quotation.');
    
    const doc = new jsPDF();
    const timestamp = new Date().toLocaleString();
    const qNum = isEditing ? originalData.quotationNumber : `QTN-${settings.lastQuotationNumber + 1}`;

    // Header Design
    doc.setFillColor(30, 80, 220); // Modern Blue
    doc.rect(0, 0, 210, 45, 'F');
    
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(24);
    doc.text(settings.companyName, 14, 20);
    
    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    doc.text(settings.companyAddress, 14, 28);
    doc.text(`Email: ${settings.companyEmail} | Tel: ${settings.companyPhone}`, 14, 33);
    doc.text(`TAX TIN: ${settings.companyTin || '---'}`, 14, 38);

    doc.setFontSize(18);
    doc.setFont("helvetica", "bold");
    doc.text("QUOTATION", 196, 20, { align: 'right' });
    doc.setFontSize(10);
    doc.text(qNum, 196, 28, { align: 'right' });

    // Banner
    doc.setFillColor(241, 245, 249);
    doc.rect(0, 45, 210, 12, 'F');
    doc.setTextColor(71, 85, 105);
    doc.setFontSize(9);
    doc.text(`DOCUMENT DATE: ${timestamp}`, 14, 52.5);
    doc.text(`VALIDITY: 15 CALENDAR DAYS`, 196, 52.5, { align: 'right' });

    // Partner Info
    doc.setTextColor(0, 0, 0);
    doc.setFontSize(10);
    doc.setFont("helvetica", "bold");
    doc.text("PROPOSAL FOR:", 14, 70);
    
    doc.setFontSize(14);
    doc.text(selectedCustomer?.name.toUpperCase() || "WALK-IN PARTNER", 14, 78, { maxWidth: 120 });
    
    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(100, 100, 100);
    const p = selectedCustomer as any;
    
    let leftY = selectedCustomer && selectedCustomer.name.length > 35 ? 88 : 84; 
    const addrLines = doc.splitTextToSize(`Address: ${p?.address || 'N/A'}`, 100);
    doc.text(addrLines, 14, leftY);
    leftY += (addrLines.length * 4.5);
    
    doc.text(`Contact: ${p?.phone || 'N/A'}`, 14, leftY);
    leftY += 5;
    doc.text(`Tax Ref: ${p?.tinNumber || 'N/A'}`, 14, leftY);
    leftY += 8;

    // Right side details
    doc.setTextColor(0, 0, 0);
    doc.setFont("helvetica", "bold");
    doc.text("SUMMARY_STATS:", 140, 70);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text(`Line Items: ${quotationItems.length}`, 140, 78);
    doc.text(`Total Units: ${quotationItems.reduce((s, i) => s + i.qty, 0)}`, 140, 83);
    doc.text(`Currency: OMR`, 140, 88);

    // Item Table
    autoTable(doc, {
      startY: Math.max(leftY, 105),
      head: [['#', 'DESCRIPTION', 'UOM', 'QTY', 'UNIT_PRICE', 'VAT%', 'VAT_AMT', 'TOTAL']],
      body: quotationItems.map((item, idx) => [
        idx + 1,
        item.name.toUpperCase(),
        (item.unit || 'PCS').toUpperCase(),
        item.qty,
        item.price.toFixed(2),
        `${item.vatRate}%`,
        item.vatAmount.toFixed(2),
        item.total.toFixed(2)
      ]),
      theme: 'grid',
      styles: { fontSize: 8, cellPadding: 3 },
      headStyles: { fillColor: [30, 80, 220], textColor: [255, 255, 255], fontStyle: 'bold' },
      columnStyles: {
        0: { cellWidth: 10 },
        1: { cellWidth: 'auto' },
        2: { cellWidth: 15, halign: 'center' },
        3: { cellWidth: 15, halign: 'center' },
        4: { cellWidth: 20, halign: 'right' },
        5: { cellWidth: 12, halign: 'center' },
        6: { cellWidth: 20, halign: 'right' },
        7: { cellWidth: 25, halign: 'right' },
      }
    });

    const finalY = (doc as any).lastAutoTable.finalY + 10;

    // Totals
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(130, finalY - 5, 66, 40, 2, 2, 'F');
    
    const displayTotals = [
      { label: 'Subtotal:', value: subtotal },
      { label: `VAT Total (${vatRate}%):`, value: totalVat },
      { label: 'Discount:', value: -discount },
      { label: 'Adjustment:', value: tax }
    ];

    let ty = finalY;
    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    displayTotals.forEach(row => {
      doc.setTextColor(100, 100, 100);
      doc.text(row.label, 135, ty);
      doc.setTextColor(0, 0, 0);
      doc.text(formatCurrency(row.value).replace('$', ''), 190, ty, { align: 'right' });
      ty += 7;
    });

    doc.setDrawColor(30, 80, 220);
    doc.setLineWidth(0.5);
    doc.line(135, ty - 2, 190, ty - 2);
    ty += 5;

    doc.setFontSize(12);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(30, 80, 220);
    doc.text("NET PAYABLE:", 135, ty);
    doc.text(formatCurrency(total), 190, ty, { align: 'right' });

    // Footer
    const pageCount = (doc as any).internal.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
      doc.setPage(i);
      doc.setFontSize(8);
      doc.setTextColor(150, 150, 150);
      doc.text(`Quotation ${qNum} | Page ${i} of ${pageCount}`, 105, 290, { align: 'center' });
    }

    if (shouldPrint) {
      doc.autoPrint();
      window.open(doc.output('bloburl'), '_blank');
    } else {
      doc.save(`${qNum}.pdf`);
    }
  };

  const exportToExcel = () => {
    if (quotationItems.length === 0) return alert('Cannot export empty quotation.');
    const qNum = isEditing ? originalData.quotationNumber : `QTN-${settings.lastQuotationNumber + 1}`;
    
    // Header Info
    const headerData = [
      ["COMPANY NAME:", settings.companyName],
      ["TAX TIN:", settings.trn || '---'],
      ["QUOTATION NO:", qNum],
      ["DATE:", new Date().toLocaleDateString()],
      [],
      ["", "", "QUOTATION"],
      [],
      ["CUSTOMER NAME:", selectedCustomer?.name || 'Walk-in'],
      ["CUSTOMER ADDR:", selectedCustomer?.address || '---'],
      ["CUSTOMER TIN:", selectedCustomer?.tinNumber || '---'],
      [],
      ["S.NO.", "ITEM DESCRIPTION", "UNIT", "QUANTITY", "PRICE", "VAT%", "VAT AMOUNT", "TOTAL"]
    ];

    const wsData = [...headerData];

    quotationItems.forEach((item, index) => {
      wsData.push([
        index + 1,
        item.name,
        item.unit,
        item.qty,
        item.price,
        item.vatRate + '%',
        item.vatAmount,
        item.total
      ]);
    });

    wsData.push([]);
    wsData.push(["", "", "", "", "", "SUBTOTAL:", "", subtotal]);
    if(useVat) wsData.push(["", "", "", "", "", "TOTAL VAT:", "", totalVat]);
    wsData.push(["", "", "", "", "", "DISCOUNT:", "", discount]);
    wsData.push(["", "", "", "", "", "GRAND TOTAL:", "", total]);
    wsData.push([]);
    wsData.push([`AMOUNT IN WORDS ${amountToWords(total).toUpperCase()} ONLY`]);

    const ws = XLSX.utils.aoa_to_sheet(wsData);

    const wordsRowIndex = headerData.length + quotationItems.length + (useVat ? 6 : 5);

    ws['!merges'] = [
      { s: { r: 5, c: 2 }, e: { r: 5, c: 5 } }, // QUOTATION title
      { s: { r: wordsRowIndex, c: 0 }, e: { r: wordsRowIndex, c: 7 } }
    ];

    ws['!cols'] = [
      { wch: 10 }, { wch: 40 }, { wch: 10 }, { wch: 10 }, { wch: 15 },
      { wch: 10 }, { wch: 15 }, { wch: 15 }
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Quotation Details");
    XLSX.writeFile(wb, `Quotation_${qNum}.xlsx`);
  };

  return (
    <div className="h-full flex flex-col gap-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-high-ink text-blue-600">QUOTATION CENTER</h1>
          <p className="text-xs font-semibold opacity-40 uppercase tracking-[0.2em]">{isEditing ? `Managing ${originalData.quotationNumber}` : 'Draft new proposal'}</p>
        </div>

        {/* Search Bar */}
        <div className="flex-1 max-w-sm mx-10 relative">
          <div className="relative group">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 opacity-20" size={18} />
            <input 
              type="text"
              placeholder="Load Quotation..."
              value={quotationSearchQuery}
              onChange={(e) => { setQuotationSearchQuery(e.target.value); setShowQuotationResults(true); }}
              className="w-full pl-10 pr-4 py-2.5 bg-high-ink/5 border border-high-ink/10 rounded-xl text-xs font-bold uppercase tracking-wider focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/20"
            />
            {showQuotationResults && quotationSearchQuery && (
              <div className="absolute top-full left-0 right-0 mt-2 bg-white border border-high-ink/10 rounded-xl shadow-2xl z-50 max-h-60 overflow-y-auto">
                {allQuotations.filter(q => q.quotationNumber.includes(quotationSearchQuery) || q.customerName.toLowerCase().includes(quotationSearchQuery.toLowerCase())).map(q => (
                  <button key={q.id} onClick={() => loadQuotation(q)} className="w-full text-left p-4 hover:bg-high-ink/5 border-b border-high-ink/5 last:border-none flex justify-between items-center transition-colors">
                    <div>
                      <p className="text-xs font-black text-blue-600 tracking-widest">{q.quotationNumber}</p>
                      <p className="text-[10px] font-bold opacity-60 uppercase">{q.customerName}</p>
                    </div>
                    <span className={cn("text-[8px] font-black px-2 py-0.5 rounded-full uppercase", q.status === 'converted' ? "bg-green-100 text-green-700" : "bg-blue-100 text-blue-700")}>{q.status}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex gap-2">
          {isEditing && originalData.status !== 'converted' && (
            <button onClick={convertToInvoice} className="flex items-center gap-2 bg-green-600 text-white px-5 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-green-700 transition-all shadow-lg">
              <ArrowRightLeft size={16} />
              Convert to Invoice
            </button>
          )}
          <button onClick={() => saveQuotation('sent')} className="flex items-center gap-2 bg-blue-600 text-white px-5 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-blue-700 transition-all shadow-lg">
            <Save size={16} />
            {isEditing ? 'Update Quotation' : 'Save & Close'}
          </button>
          <button onClick={resetForm} className="px-4 py-2 border border-high-ink/10 rounded-xl text-[10px] font-black uppercase tracking-widest opacity-40 hover:opacity-100 transition-all">Cancel</button>
        </div>
      </div>

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-3 gap-8 min-h-0">
        <div className="lg:col-span-2 flex flex-col gap-6 min-h-0">
          {/* Main Input Area */}
          <div className="bg-white rounded-2xl border border-[#141414]/5 shadow-sm p-6 flex flex-col gap-6">
            <div className="flex gap-6">
              <div className="flex-1 relative">
                <label className="text-[10px] font-bold text-[#141414]/40 uppercase mb-2 block tracking-widest">Target Partner / Selection</label>
                <div className="flex gap-2 mb-2">
                  <button onClick={() => setPartnerType('customer')} className={cn("px-4 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-widest transition-all", partnerType === 'customer' ? "bg-high-ink text-high-bg" : "bg-high-ink/5 opacity-40 hover:opacity-100")}>Prospective Customer</button>
                  <button onClick={() => setPartnerType('supplier')} className={cn("px-4 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-widest transition-all", partnerType === 'supplier' ? "bg-high-ink text-high-bg" : "bg-high-ink/5 opacity-40 hover:opacity-100")}>Business Supplier</button>
                </div>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 text-[#141414]/30" size={18} />
                  <input 
                    type="text" 
                    placeholder={selectedCustomer ? selectedCustomer.name : `Search registered ${partnerType}s...`}
                    value={customerSearch}
                    onChange={(e) => { setCustomerSearch(e.target.value); setShowCustResults(true); setCustResultIndex(0); }}
                    onKeyDown={handleCustKeyDown}
                    className={cn(
                      "w-full pl-10 pr-4 py-3 bg-[#141414]/2 border rounded-xl text-sm font-bold focus:outline-none focus:ring-2 focus:ring-[#141414]/5 transition-all uppercase tracking-tight",
                      selectedCustomer ? "border-green-200 text-green-700 bg-green-50" : "border-[#141414]/10"
                    )}
                  />
                  {showCustResults && customerSearch && (
                    <div className="absolute top-full left-0 right-0 mt-2 bg-white border border-[#141414]/10 rounded-xl shadow-2xl z-20 max-h-60 overflow-y-auto">
                      {filteredPartners.map((c, idx) => (
                        <button 
                          key={c.id} 
                          onClick={() => { setSelectedCustomer(c as Customer); setShowCustResults(false); setCustomerSearch(''); itemSearchRef.current?.focus(); }} 
                          className={cn(
                            "w-full text-left px-4 py-3 border-b border-[#141414]/5 last:border-none flex items-center justify-between group",
                            idx === custResultIndex ? "bg-high-ink text-high-bg" : "hover:bg-[#141414]/5"
                          )}
                        >
                          <div>
                            <p className="text-sm font-bold">{c.name}</p>
                            <p className={cn("text-[10px] font-mono", idx === custResultIndex ? "opacity-60" : "text-[#141414]/40")}>Reference Account</p>
                          </div>
                          <Plus size={14} className={cn("opacity-0 group-hover:opacity-100", idx === custResultIndex && "opacity-100")} />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div className="w-48">
                <label className="text-[10px] font-bold text-[#141414]/40 uppercase mb-2 block tracking-widest text-right">Reference #</label>
                <div className="bg-[#141414]/5 p-3 rounded-2xl border border-blue-100 text-xs font-black uppercase tracking-widest text-blue-600 flex items-center justify-center">
                  {isEditing ? originalData.quotationNumber : `QTN-${settings.lastQuotationNumber + 1}`}
                </div>
              </div>
            </div>

            <div className="relative">
              <label className="text-[10px] font-bold text-[#141414]/40 uppercase mb-2 block tracking-widest">Asset Catalog Lookup</label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-[#141414]/30" size={18} />
                <input 
                  ref={itemSearchRef}
                  type="text" 
                  placeholder="Scan barcode or type SKU name..." 
                  value={itemSearch}
                  onChange={(e) => { setItemSearch(e.target.value); setShowItemResults(true); setItemResultIndex(0); }}
                  onKeyDown={handleItemKeyDown}
                  className="w-full pl-10 pr-4 py-3 bg-[#141414]/2 border border-[#141414]/10 rounded-xl text-sm font-bold focus:outline-none focus:ring-2 focus:ring-[#141414]/5 uppercase tracking-tight"
                />
                {showItemResults && itemSearch && (
                  <div className="absolute top-full left-0 right-0 mt-2 bg-white border border-[#141414]/10 rounded-xl shadow-2xl z-20 max-h-60 overflow-y-auto">
                    {filteredItems.map((i, idx) => (
                      <button 
                        key={i.id} 
                        onClick={() => addItem(i)} 
                        className={cn(
                          "w-full text-left px-4 py-3 border-b border-[#141414]/5 last:border-none flex items-center justify-between group",
                          idx === itemResultIndex ? "bg-high-ink text-high-bg" : "hover:bg-[#141414]/5"
                        )}
                      >
                        <div className="flex items-center gap-4">
                          <div className={cn("w-10 h-10 rounded-lg flex items-center justify-center", idx === itemResultIndex ? "bg-white/10" : "bg-[#141414]/5")}><ShoppingBag size={18} className={cn(idx === itemResultIndex ? "text-white/60" : "text-[#141414]/40")} /></div>
                          <div>
                            <p className="text-sm font-bold">{i.name}</p>
                            {i.nameAr && <p className="text-[10px] font-medium opacity-60 text-right" dir="rtl">{i.nameAr}</p>}
                            <p className={cn("text-[10px] font-mono", idx === itemResultIndex ? "opacity-60" : "text-[#141414]/40")}>{i.code} | Stock: {i.currentStock}</p>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-bold">{formatCurrency(i.salePrice)}</p>
                          <Plus size={14} className={cn("ml-auto opacity-0 group-hover:opacity-100", idx === itemResultIndex && "opacity-100")} />
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Items List */}
          <div className="bg-white rounded-2xl border border-[#141414]/5 shadow-sm flex-1 overflow-hidden flex flex-col min-h-0">
            <div className="px-6 py-4 bg-[#141414]/2 border-b border-[#141414]/5 grid grid-cols-12 gap-2">
              <div className="col-span-1 text-[10px] font-bold text-[#141414]/40 uppercase tracking-widest">S.No</div>
              <div className="col-span-4 text-[10px] font-bold text-[#141414]/40 uppercase tracking-widest text-left pl-2">Description</div>
              <div className="col-span-1 text-[10px] font-bold text-[#141414]/40 uppercase tracking-widest text-center">UOM</div>
              <div className="col-span-1 text-[10px] font-bold text-[#141414]/40 uppercase tracking-widest text-center">Qty</div>
              <div className="col-span-1 text-[10px] font-bold text-[#141414]/40 uppercase tracking-widest text-right">Price</div>
              <div className="col-span-1 text-[10px] font-bold text-[#141414]/40 uppercase tracking-widest text-center">VAT%</div>
              <div className="col-span-1 text-[10px] font-bold text-[#141414]/40 uppercase tracking-widest text-right">VAT Amt</div>
              <div className="col-span-2 text-[10px] font-bold text-[#141414]/40 uppercase tracking-widest text-right">Total</div>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-3">
              <AnimatePresence initial={false}>
                {quotationItems.map((item, index) => (
                  <motion.div 
                    key={item.id} 
                    initial={{ height: 0, opacity: 0 }} 
                    animate={{ height: 'auto', opacity: 1 }} 
                    exit={{ height: 0, opacity: 0 }}
                    className="grid grid-cols-12 gap-2 items-center group overflow-hidden border-b border-[#141414]/2 pb-2 last:border-none"
                  >
                    <div className="col-span-1 text-[10px] font-bold text-[#141414]/30 mono">{index + 1}</div>
                    <div className="col-span-4 flex items-center gap-2">
                      <button onClick={() => removeItem(item.id)} className="p-1 text-red-300 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"><Trash2 size={12} /></button>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#141414] uppercase tracking-tighter truncate">{item.name}</p>
                        {item.nameAr && <p className="text-[9px] font-medium opacity-50 truncate" dir="rtl">{item.nameAr}</p>}
                      </div>
                    </div>
                    <div className="col-span-1 text-center text-[10px] font-bold opacity-40 uppercase">{item.unit || 'PCS'}</div>
                    <div className="col-span-1 flex justify-center">
                      <div className="flex items-center gap-1.5 px-1.5 py-0.5 bg-[#141414]/2 rounded border border-[#141414]/5">
                        <input 
                          ref={index === quotationItems.length - 1 ? qtyInputRef : null}
                          type="number" 
                          value={item.qty} 
                          onChange={(e) => updateQty(item.id, Number(e.target.value))}
                          onKeyDown={handleQtyKeyDown}
                          className="w-10 bg-transparent text-center text-[10px] font-bold focus:outline-none"
                        />
                      </div>
                    </div>
                    <div className="col-span-1 text-right text-[10px] font-bold mono opacity-60">{formatCurrency(item.price)}</div>
                    <div className="col-span-1 text-center">
                       <span className="text-[10px] font-black text-blue-600/40">{item.vatRate}%</span>
                    </div>
                    <div className="col-span-1 text-right text-[10px] font-bold text-green-600/60 mono">{formatCurrency(item.vatAmount)}</div>
                    <div className="col-span-2 text-right text-xs font-bold text-[#141414] mono">{formatCurrency(item.total)}</div>
                  </motion.div>
                ))}
              </AnimatePresence>
              {quotationItems.length === 0 && (
                <div className="h-full flex flex-col items-center justify-center space-y-4 opacity-20 py-20 border-2 border-dashed border-[#141414]/10 rounded-3xl">
                  <Calculator size={48} strokeWidth={1.5} />
                  <p className="font-mono text-xs uppercase font-bold tracking-widest">Proposal Engine Idle</p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Sidebar Summary */}
        <div className="lg:col-span-1 space-y-6">
          {/* Action Hub - Prominent Buttons at Top */}
          <div className="bg-[#141414] p-6 rounded-2xl shadow-xl space-y-4">
            <h3 className="text-xs font-black text-white uppercase tracking-[0.2em] flex items-center gap-2 border-b border-white/5 pb-4">
              <History size={16} className="text-blue-400" />
              Document Actions
            </h3>
            
            <div className="grid grid-cols-1 gap-2">
              <button 
                onClick={() => saveQuotation('sent')}
                className="w-full py-4 rounded-xl bg-blue-600 text-white text-[11px] font-black hover:bg-blue-700 transition-all uppercase tracking-[0.15em] flex items-center justify-center gap-3 cursor-pointer shadow-[0_10px_20px_-5px_rgba(37,99,235,0.4)] active:scale-[0.98]"
              >
                <Save size={18} />
                {isEditing ? 'UPDATE PROPOSAL' : 'COMMIT & ISSUE PROPOSAL'}
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button 
                onClick={() => generatePDF(true)}
                className="flex flex-col items-center justify-center gap-2 p-3 rounded-xl bg-white/5 border border-white/10 text-white hover:bg-white/10 transition-all group"
              >
                <Printer size={18} className="text-blue-400 group-hover:scale-110 transition-transform" />
                <span className="text-[8px] font-black uppercase tracking-widest opacity-60">Print</span>
              </button>
              <button 
                onClick={() => generatePDF(false)}
                className="flex flex-col items-center justify-center gap-2 p-3 rounded-xl bg-white/5 border border-white/10 text-white hover:bg-white/10 transition-all group"
              >
                <FileText size={18} className="text-red-400 group-hover:scale-110 transition-transform" />
                <span className="text-[8px] font-black uppercase tracking-widest opacity-60">PDF</span>
              </button>
              <button 
                onClick={exportToExcel}
                className="flex flex-col items-center justify-center gap-2 p-3 rounded-xl bg-white/5 border border-white/10 text-white hover:bg-white/10 transition-all group"
              >
                <Table size={18} className="text-green-400 group-hover:scale-110 transition-transform" />
                <span className="text-[8px] font-black uppercase tracking-widest opacity-60">Excel</span>
              </button>
            </div>
            
            {isEditing && originalData.status !== 'converted' && (
              <button 
                onClick={convertToInvoice}
                className="w-full py-3 rounded-xl bg-green-500 text-white text-[10px] font-black border border-green-400/20 hover:bg-green-600 transition-all uppercase tracking-widest flex items-center justify-center gap-2 cursor-pointer shadow-lg"
              >
                <ArrowRightLeft size={16} />
                Convert to Final Invoice
              </button>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-[#141414]/5 shadow-sm p-6 space-y-6">
             <h2 className="text-sm font-extrabold uppercase italic tracking-tight border-b border-[#141414]/5 pb-4 serif-italic">Financial Summary</h2>
             <div className="space-y-4">
                <div className="flex justify-between items-center text-sm">
                  <span className="font-bold text-[#141414]/40 uppercase tracking-widest text-[10px]">Net Value</span>
                  <span className="mono font-bold">{formatCurrency(subtotal)}</span>
                </div>
                
                <div className="p-3 bg-high-bg border border-high-line rounded-xl flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <input 
                      type="checkbox" 
                      id="vat-toggle"
                      checked={useVat}
                      onChange={(e) => setUseVat(e.target.checked)}
                      className="w-4 h-4 rounded border-gray-300 text-high-ink focus:ring-high-ink"
                    />
                    <label htmlFor="vat-toggle" className="text-[10px] font-bold uppercase tracking-wider cursor-pointer">Apply Tax Recovery (VAT ON)</label>
                  </div>
                  <span className="mono text-xs font-bold">{formatCurrency(totalVat)}</span>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-[10px] font-bold text-[#141414]/40 uppercase block mb-1">Discount</label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-[#141414]/30">OMR</span>
                      <input type="number" value={discount} onChange={(e) => setDiscount(Number(e.target.value))} className="w-full bg-[#141414]/2 border border-[#141414]/10 rounded-xl px-12 py-3 text-sm font-bold text-red-700 focus:outline-none focus:ring-2 focus:ring-red-500/10" />
                    </div>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-[#141414]/40 uppercase block mb-1">Adjustment</label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-[#141414]/30">OMR</span>
                      <input type="number" value={tax} onChange={(e) => setTax(Number(e.target.value))} className="w-full bg-[#141414]/2 border border-[#141414]/10 rounded-xl px-12 py-3 text-sm font-bold text-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500/10" />
                    </div>
                  </div>
                </div>
                <div className="pt-4 border-t border-dashed border-[#141414]/10">
                  <div className="flex flex-col items-end">
                    <p className="text-[10px] font-bold text-[#141414]/40 uppercase tracking-widest mb-1">Grand Total</p>
                    <p className="text-4xl font-bold text-[#141414] tracking-tighter mono">{formatCurrency(total)}</p>
                    <div className="mt-2 flex items-center gap-2">
                       <div className="w-2 h-2 rounded-full bg-blue-500" />
                       <span className="text-[10px] font-bold uppercase tracking-widest">Proposal Estimate</span>
                    </div>
                  </div>
                </div>
             </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#141414]/5 shadow-sm p-6 space-y-4">
            <h3 className="text-xs font-bold uppercase tracking-widest flex items-center gap-2 border-b border-[#141414]/5 pb-3">
              <ShoppingBag size={16} className="text-blue-500" />
              Document Preview
            </h3>
            <div className="bg-[#141414]/2 border border-[#141414]/5 rounded-xl p-4 font-mono text-[10px] space-y-2">
              <div className="flex justify-between"><span>SERIAL:</span> <span className="font-bold text-blue-600">QTN-{settings.lastQuotationNumber + 1}</span></div>
              <div className="flex justify-between"><span>STATUS:</span> <span className="font-bold uppercase">DRAFT</span></div>
              <div className="flex justify-between"><span>ITEMS:</span> <span className="font-bold text-blue-600">{quotationItems.length}</span></div>
              <div className="flex justify-between"><span>UNITS:</span> <span className="font-bold text-blue-600">{quotationItems.reduce((s,i) => s+i.qty, 0)}</span></div>
              <div className="pt-2 border-t border-[#141414]/5 flex justify-between uppercase"><span>VAT:</span> <span className="font-bold">{formatCurrency(totalVat)}</span></div>
            </div>
            
            {isEditing && originalData.status === 'sent' && (
              <div className="grid grid-cols-2 gap-2 pt-2">
                 <button onClick={() => saveQuotation('accepted')} className="flex items-center justify-center gap-2 bg-green-50 text-green-700 p-3 rounded-xl border border-green-200 text-[9px] font-black uppercase tracking-widest hover:bg-green-100 transition-all">
                    <CheckCircle size={14} /> Accept
                 </button>
                 <button onClick={() => saveQuotation('rejected')} className="flex items-center justify-center gap-2 bg-red-50 text-red-700 p-3 rounded-xl border border-red-200 text-[9px] font-black uppercase tracking-widest hover:bg-red-100 transition-all">
                    <XCircle size={14} /> Reject
                 </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
