import React, { useState, useEffect, useRef } from 'react';
import { collection, onSnapshot, addDoc, query, orderBy, writeBatch, doc, getDocs, where, getDoc, limit, serverTimestamp } from '../lib/firebase';
import { db } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { Plus, Trash2, Save, X, Search, FileText, User, ShoppingBag, Receipt, Calculator, Printer, FileDown, Table, History, RotateCcw, ArrowLeft, Truck, FileSpreadsheet } from 'lucide-react';
import { formatCurrency, cn, handleFirestoreError, OperationType, amountToWords } from '../lib/utils';
import { motion, AnimatePresence } from 'motion/react';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

interface Supplier { 
  id: string; 
  name: string; 
  currentBalance: number; 
  phone?: string;
  email?: string;
  address?: string;
}

interface Item { id: string; name: string; nameAr?: string; code: string; purchasePrice: number; currentStock: number; unit: string; }

interface ReturnItem { 
  id: string; 
  name: string; 
  nameAr?: string; 
  qty: number; 
  originalQty: number; 
  price: number; 
  total: number; 
  unit: string; 
  vatRate: number;
  vatAmount: number;
}

export function PurchaseReturns({ setView }: { setView: (v: string) => void }) {
  const { user } = useAuth();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  
  const [selectedSupplier, setSelectedSupplier] = useState<Supplier | null>(null);
  const [returnItems, setReturnItems] = useState<ReturnItem[]>([]);
  const [paymentType, setPaymentType] = useState<'cash' | 'credit'>('credit');
  const [reason, setReason] = useState('Stock Damaged');
  const [discount, setDiscount] = useState(0);
  const [adjustment, setAdjustment] = useState(0);
  const [useVat, setUseVat] = useState(true);
  
  const [allPurchases, setAllPurchases] = useState<any[]>([]);
  const [allReturns, setAllReturns] = useState<any[]>([]);
  const [purchaseSearchQuery, setPurchaseSearchQuery] = useState('');
  const [showPurchaseResults, setShowPurchaseResults] = useState(false);
  const [loadedPurchase, setLoadedPurchase] = useState<any>(null);

  const [isEditingReturn, setIsEditingReturn] = useState(false);
  const [editingReturnId, setEditingReturnId] = useState<string | null>(null);
  const [originalReturnData, setOriginalReturnData] = useState<any>(null);

  const [supplierSearch, setSupplierSearch] = useState('');
  const [itemSearch, setItemSearch] = useState('');
  const [showSuppResults, setShowSuppResults] = useState(false);
  const [showItemResults, setShowItemResults] = useState(false);

  const supplierInputRef = useRef<HTMLInputElement>(null);
  const itemInputRef = useRef<HTMLInputElement>(null);
  const lastQtyInputRef = useRef<HTMLInputElement>(null);

  const [settings, setSettings] = useState({
    companyName: 'IQ TRADE COMPANY',
    companyAddress: 'Distribution & Logistics Node',
    companyEmail: '',
    companyPhone: '',
    companyTin: '',
    vatRate: 5,
    lastPurchaseReturnNumber: 1000
  });

  useEffect(() => {
    const qS = query(collection(db, 'suppliers'), orderBy('name'));
    const unsubscribeS = onSnapshot(qS, (s) => setSuppliers(s.docs.map(d => ({ id: d.id, ...d.data() } as Supplier))), (error) => {
      handleFirestoreError(error, OperationType.LIST, 'suppliers');
    });
    
    const qI = query(collection(db, 'items'), orderBy('name'));
    const unsubscribeI = onSnapshot(qI, (s) => setItems(s.docs.map(d => ({ id: d.id, ...d.data() } as Item))), (error) => {
      handleFirestoreError(error, OperationType.LIST, 'items');
    });

    const unsubscribeSett = onSnapshot(doc(db, 'settings', 'global'), (s) => {
      if (s.exists()) {
        const data = s.data();
        setSettings({
          companyName: data.companyName || 'IQ TRADE COMPANY',
          companyAddress: data.companyAddress || 'Distribution & Logistics Node',
          companyEmail: data.companyEmail || '',
          companyPhone: data.companyPhone || '',
          companyTin: data.companyTin || '',
          vatRate: data.vatRate || 5,
          lastPurchaseReturnNumber: data.lastPurchaseReturnNumber || 1000
        });
      }
    }, (error) => {
      console.error("Error syncing settings:", error);
    });

    const qPurchases = query(collection(db, 'purchases'), limit(300));
    const unsubscribePurchases = onSnapshot(qPurchases, (snapshot) => {
      setAllPurchases(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    }, (error) => console.error("Purchases sync error:", error));

    const qReturns = query(collection(db, 'purchase_returns'), limit(300));
    const unsubscribeReturns = onSnapshot(qReturns, (snapshot) => {
      setAllReturns(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    }, (error) => console.error("Purchase Returns sync error:", error));
    
    return () => { unsubscribeS(); unsubscribeI(); unsubscribeSett(); unsubscribePurchases(); unsubscribeReturns(); };
  }, []);

  const subtotal = returnItems.reduce((sum, item) => sum + (item.price * item.qty), 0);
  const totalVat = useVat ? returnItems.reduce((sum, item) => sum + item.vatAmount, 0) : 0;
  const total = subtotal + totalVat - discount + adjustment;

  const handlePurchaseSearch = (val: string) => {
    setPurchaseSearchQuery(val);
    setShowPurchaseResults(val.length > 0);
  };

  const filteredPurchases = allPurchases.filter(p => {
    if (!purchaseSearchQuery) return false;
    const queryStr = purchaseSearchQuery.toLowerCase();
    return (
      (p.purchaseNumber || '').toLowerCase().includes(queryStr) ||
      (p.supplierName || '').toLowerCase().includes(queryStr)
    );
  }).slice(0, 10);

  const filteredReturns = allReturns.filter(ret => {
    if (!purchaseSearchQuery) return false;
    const queryStr = purchaseSearchQuery.toLowerCase();
    return (
      (ret.returnNumber || '').toLowerCase().includes(queryStr) ||
      (ret.supplierName || '').toLowerCase().includes(queryStr)
    );
  }).slice(0, 10);

  const filteredSupps = suppliers.filter(s => s.name.toLowerCase().includes(supplierSearch.toLowerCase()));
  const filteredItems = items.filter(i => i.name.toLowerCase().includes(itemSearch.toLowerCase()) || i.code.includes(itemSearch)).slice(0, 10);

  const loadPurchaseForReturn = (purchase: any) => {
    const supplier = suppliers.find(s => s.id === purchase.supplierId);
    if (supplier) {
      setSelectedSupplier(supplier);
      setSupplierSearch(supplier.name);
    } else {
      setSelectedSupplier({ id: purchase.supplierId, name: purchase.supplierName, currentBalance: 0 } as Supplier);
      setSupplierSearch(purchase.supplierName);
    }

    const itemsForReturn: ReturnItem[] = (purchase.items || []).map((item: any) => ({
      ...item,
      originalQty: item.qty,
      qty: 0,
      vatAmount: 0,
      total: 0
    }));

    setReturnItems(itemsForReturn);
    setPaymentType(purchase.paymentType === 'cash' ? 'cash' : 'credit');
    setLoadedPurchase(purchase);
    setIsEditingReturn(false);
    setShowPurchaseResults(false);
    setPurchaseSearchQuery('');
    setTimeout(() => itemInputRef.current?.focus(), 100);
  };

  const loadReturnForEdit = (ret: any) => {
    const supplier = suppliers.find(s => s.id === ret.supplierId);
    if (supplier) {
      setSelectedSupplier(supplier);
      setSupplierSearch(supplier.name);
    } else {
      setSelectedSupplier({ id: ret.supplierId, name: ret.supplierName, currentBalance: 0 } as Supplier);
      setSupplierSearch(ret.supplierName);
    }

    // Ensure all numeric fields are correctly parsed to prevent zero-value display issues
    const itemsWithValues = (ret.items || []).map((i: any) => {
      const qty = Number(i.qty || 0);
      const price = Number(i.price || 0);
      const vatRate = Number(i.vatRate || settings.vatRate);
      const rowSubtotal = qty * price;
      const rowVat = i.vatAmount !== undefined ? Number(i.vatAmount) : (rowSubtotal * (vatRate / 100));
      
      return {
        ...i,
        qty,
        price,
        vatRate,
        vatAmount: rowVat,
        total: i.total !== undefined ? Number(i.total) : (rowSubtotal + rowVat),
        originalQty: i.originalQty || 99999
      };
    });

    setReturnItems(itemsWithValues);
    setPaymentType(ret.paymentType);
    setReason(ret.reason);
    setDiscount(ret.discount || 0);
    setAdjustment(ret.adjustment || 0);
    setUseVat(ret.useVat !== undefined ? ret.useVat : true);
    setLoadedPurchase(ret.originalPurchaseId !== 'MANUAL' ? { id: ret.originalPurchaseId, purchaseNumber: ret.originalPurchaseNumber } : null);
    
    setIsEditingReturn(true);
    setEditingReturnId(ret.id);
    setOriginalReturnData(ret);
    
    setShowPurchaseResults(false);
    setPurchaseSearchQuery('');
    setTimeout(() => itemInputRef.current?.focus(), 100);
  };

  const printReturnVoucher = (vNum?: string) => {
    if (returnItems.length === 0) return alert('No items to print.');
    
    const displayNum = vNum || (isEditingReturn ? originalReturnData?.returnNumber : 'DRAFT');
    const doc = new jsPDF();
    const margin = 15;
    const invNo = displayNum;

    // Header Design
    doc.setFillColor(30, 41, 59); // Slate Blue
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
    doc.text("PURCHASE RETURN", 196, 20, { align: 'right' });
    doc.setFontSize(10);
    doc.text(invNo, 196, 28, { align: 'right' });

    // Banner
    doc.setFillColor(241, 245, 249);
    doc.rect(0, 45, 210, 12, 'F');
    doc.setTextColor(71, 85, 105);
    doc.setFontSize(9);
    doc.text(`DOCUMENT DATE: ${new Date().toLocaleString()}`, 14, 52.5);
    doc.text(`PAYMENT TYPE: ${paymentType.toUpperCase()} CREDIT`, 196, 52.5, { align: 'right' });

    // Partner Info
    doc.setTextColor(0, 0, 0);
    doc.setFontSize(10);
    doc.setFont("helvetica", "bold");
    doc.text("RETURN TO:", 14, 70);
    
    doc.setFontSize(14);
    doc.text(selectedSupplier?.name.toUpperCase() || "MANUAL SUPPLIER", 14, 78, { maxWidth: 120 });
    
    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(100, 100, 100);
    const p = selectedSupplier as any;
    
    let leftY = selectedSupplier && selectedSupplier.name.length > 35 ? 88 : 84;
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
    doc.text("RETURN DETAILS:", 140, 70);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text(`Reference Purchase: ${loadedPurchase?.purchaseNumber || 'Manual'}`, 140, 78);
    doc.text(`Reason: ${reason}`, 140, 83);
    doc.text(`Total Items: ${returnItems.reduce((s, i) => s + i.qty, 0)}`, 140, 88);

    autoTable(doc, {
      startY: Math.max(leftY, 105),
      head: [['S.No', 'Description', 'Barcode', 'Code', 'Unit', 'Qty', 'Unit Price', 'VAT', 'Total']],
      body: returnItems.filter(i => i.qty > 0).map((item, idx) => [
        idx + 1,
        item.name,
        item.barcode || '---',
        item.itemCode || '---',
        item.unit || '---',
        item.qty,
        formatCurrency(item.price),
        formatCurrency(item.vatAmount),
        formatCurrency(item.total)
      ]),
      theme: 'grid',
      headStyles: { fillColor: [30, 41, 59] },
      styles: { fontSize: 8 }
    });

    const summaryX = 140;
    const valueX = 195;
    let finalY = (doc as any).lastAutoTable.finalY + 10;

    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    
    // Subtotal
    doc.text('Subtotal:', summaryX, finalY);
    doc.text(formatCurrency(subtotal), valueX, finalY, { align: 'right' });
    finalY += 6;

    // VAT
    if (useVat) {
      doc.text(`VAT Total (${settings.vatRate}%):`, summaryX, finalY);
      doc.text(formatCurrency(totalVat), valueX, finalY, { align: 'right' });
      finalY += 6;
    }

    // Discount
    doc.text('Discount:', summaryX, finalY);
    doc.text(`-${formatCurrency(discount)}`, valueX, finalY, { align: 'right' });
    finalY += 6;

    // Adjustment
    doc.text('Adjustment:', summaryX, finalY);
    doc.text(formatCurrency(adjustment), valueX, finalY, { align: 'right' });
    finalY += 4;

    // Line
    doc.setLineWidth(0.5);
    doc.line(summaryX, finalY, 195, finalY);
    finalY += 8;

    // Net Payable
    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.text('NET PAYABLE:', summaryX, finalY);
    doc.text(formatCurrency(total), valueX, finalY, { align: 'right' });
    
    finalY += 20;
    doc.setFontSize(9);
    doc.setFont('helvetica', 'italic');
    doc.text(`Authorized by:  ........................................`, margin, finalY);

    doc.save(`PUR_RETURN_${displayNum}.pdf`);
  };

  const exportReturnsToExcel = () => {
    if (allReturns.length === 0) return alert('No return data in ledger.');
    const sheetData = allReturns.map(r => ({
      'Return #': r.returnNumber,
      'Date': new Date(r.date).toLocaleDateString(),
      'Pur Ref': r.originalPurchaseNumber,
      'Supplier': r.supplierName,
      'Subtotal': r.subTotal,
      'VAT': r.vat,
      'Total': r.total,
      'Reason': r.reason,
      'Settlement': r.paymentType
    }));
    const ws = XLSX.utils.json_to_sheet(sheetData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Purchase Returns");
    XLSX.writeFile(wb, "Purchase_Returns_Report.xlsx");
  };

  const exportLedgerToPDF = () => {
    const doc = new jsPDF();
    doc.setFontSize(20);
    doc.text(`PURCHASE RETURNS LEDGER`, 15, 20);
    doc.setFontSize(10);
    doc.text(`Generated on: ${new Date().toLocaleString()}`, 15, 28);

    autoTable(doc, {
      startY: 35,
      head: [['Return #', 'Date', 'Supplier', 'Total', 'Reason']],
      body: allReturns.map(r => [
        r.returnNumber,
        new Date(r.date).toLocaleDateString(),
        r.supplierName,
        formatCurrency(r.total),
        r.reason
      ]),
      theme: 'grid',
      headStyles: { fillColor: [30, 41, 59] }
    });

    doc.save(`Purchase_Returns_Ledger.pdf`);
  };

  const selectSupplier = (s: Supplier) => {
    setSelectedSupplier(s);
    setSupplierSearch(s.name);
    setShowSuppResults(false);
    // Focus search items bar after selecting supplier
    setTimeout(() => itemInputRef.current?.focus(), 50);
  };

  const addItemManual = (item: Item) => {
    const existing = returnItems.find(i => i.id === item.id);
    if (existing) {
      updateReturnQty(item.id, existing.qty + 1);
    } else {
      const rowSubtotal = item.purchasePrice;
      const rowVat = rowSubtotal * (settings.vatRate / 100);
      setReturnItems([...returnItems, {
        id: item.id,
        name: item.name,
        nameAr: item.nameAr,
        qty: 1,
        originalQty: 99999,
        price: item.purchasePrice,
        unit: item.unit,
        vatRate: settings.vatRate,
        vatAmount: rowVat,
        total: rowSubtotal + rowVat
      }]);
    }
    setShowItemResults(false);
    setItemSearch('');
    // Auto focus the quantity input for the item just added
    setTimeout(() => lastQtyInputRef.current?.focus(), 100);
  };

  const updateReturnQty = (id: string, qty: number) => {
    setReturnItems(returnItems.map(i => {
      if (i.id === id) {
        const finalQty = Math.min(Math.max(0, qty), i.originalQty);
        const rowSubtotal = finalQty * i.price;
        const rowVat = rowSubtotal * (i.vatRate / 100);
        return { ...i, qty: finalQty, total: rowSubtotal + rowVat, vatAmount: rowVat };
      }
      return i;
    }));
  };

  const saveReturn = async () => {
    if (!selectedSupplier) return alert('Please select a supplier.');
    const itemsToReturn = returnItems.filter(i => i.qty > 0);
    if (itemsToReturn.length === 0) return alert('No items specified for return.');

    try {
      const batch = writeBatch(db);
      const timestamp = serverTimestamp();
      
      let returnRef;
      let returnNumber;
      let currentNumber = settings.lastPurchaseReturnNumber;

      if (isEditingReturn && editingReturnId) {
        returnRef = doc(db, 'purchase_returns', editingReturnId);
        returnNumber = originalReturnData.returnNumber;

        // Revert Stock
        for (const item of originalReturnData.items) {
          const itemRef = doc(db, 'items', item.id);
          const iDoc = await getDoc(itemRef);
          if (iDoc.exists()) batch.update(itemRef, { currentStock: (iDoc.data().currentStock || 0) + item.qty });
        }
        // Revert Balance
        if (originalReturnData.paymentType === 'credit') {
          const sRef = doc(db, 'suppliers', originalReturnData.supplierId);
          const sDoc = await getDoc(sRef);
          if (sDoc.exists()) batch.update(sRef, { currentBalance: (sDoc.data().currentBalance || 0) + originalReturnData.total });
        }
      } else {
        const settingsSnap = await getDoc(doc(db, 'settings', 'global'));
        if (settingsSnap.exists()) currentNumber = settingsSnap.data().lastPurchaseReturnNumber || settings.lastPurchaseReturnNumber;
        currentNumber += 1;
        returnNumber = `PRT-${currentNumber}`;
        returnRef = doc(collection(db, 'purchase_returns'));

        const settingsRef = doc(db, 'settings', 'global');
        batch.set(settingsRef, { lastPurchaseReturnNumber: currentNumber }, { merge: true });
        setSettings(prev => ({ ...prev, lastPurchaseReturnNumber: currentNumber }));
      }

      batch.set(returnRef, {
        returnNumber,
        originalPurchaseId: loadedPurchase?.id || 'MANUAL',
        originalPurchaseNumber: loadedPurchase?.purchaseNumber || 'MANUAL',
        date: isEditingReturn ? originalReturnData.date : timestamp,
        supplierId: selectedSupplier.id,
        supplierName: selectedSupplier.name,
        items: itemsToReturn.map(i => ({
          ...i,
          qty: Number(i.qty),
          price: Number(i.price),
          vatRate: Number(i.vatRate),
          vatAmount: Number(i.vatAmount),
          total: Number(i.total)
        })),
        subTotal: Number(subtotal),
        vat: Number(totalVat),
        discount: Number(discount),
        adjustment: Number(adjustment),
        total: Number(total),
        paymentType,
        reason,
        useVat,
        updatedBy: user?.uid || null,
        updatedAt: timestamp,
        ...(isEditingReturn ? {} : { createdBy: user?.uid, createdAt: timestamp }),
        isManual: !loadedPurchase
      }, { merge: true });

      // Apply New Stock (Decrease items because we are returning to supplier)
      for (const item of itemsToReturn) {
        const itemRef = doc(db, 'items', item.id);
        const iDoc = await getDoc(itemRef);
        if (iDoc.exists()) batch.update(itemRef, { currentStock: (iDoc.data().currentStock || 0) - item.qty });
      }

      // Apply New Balance (Decrease payables)
      if (paymentType === 'credit') {
        const sRef = doc(db, 'suppliers', selectedSupplier.id);
        const sDoc = await getDoc(sRef);
        if (sDoc.exists()) batch.update(sRef, { currentBalance: (sDoc.data().currentBalance || 0) - total });
      }

      const txRef = doc(collection(db, 'transactions'));
      batch.set(txRef, {
        date: timestamp,
        type: paymentType === 'cash' ? 'credit' : 'debit', 
        amount: total,
        reference: returnNumber,
        description: `Purchase Return to ${selectedSupplier.name}`,
        createdAt: timestamp
      });

      await batch.commit();
      alert(`Purchase Return ${returnNumber} Finalized.`);
      resetForm();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'purchase_returns/save');
    }
  };

  const deleteReturn = async (ret: any) => {
    if (!window.confirm(`ARE YOU ABSOLUTELY SURE YOU WANT TO VOID PURCHASE RETURN ${ret.returnNumber}? THIS ACTION CANNOT BE UNDONE.`)) return;

    try {
      const batch = writeBatch(db);
      const timestamp = serverTimestamp();

      // 1. Revert Stock (Add stock back because we are "un-returning" items to supplier)
      for (const item of ret.items) {
        if (item.qty > 0) {
          const itemRef = doc(db, 'items', item.id);
          const itemDoc = await getDoc(itemRef);
          if (itemDoc.exists()) {
            batch.update(itemRef, { 
              currentStock: (itemDoc.data().currentStock || 0) + item.qty,
              updatedAt: timestamp 
            });
          }
        }
      }

      // 2. Revert Balance (Increase payables because we un-returned the debt)
      if (ret.paymentType === 'credit') {
        const sRef = doc(db, 'suppliers', ret.supplierId);
        const sDoc = await getDoc(sRef);
        if (sDoc.exists()) {
          batch.update(sRef, { currentBalance: (sDoc.data().currentBalance || 0) + ret.total });
        }
      }

      // 3. Delete Document
      batch.delete(doc(db, 'purchase_returns', ret.id));

      // 4. Record Void Transaction
      const txRef = doc(collection(db, 'transactions'));
      batch.set(txRef, {
        date: timestamp,
        type: 'credit',
        amount: ret.total,
        reference: `VOID-${ret.returnNumber}`,
        description: `Voided Purchase Return ${ret.returnNumber} for ${ret.supplierName}`,
        createdAt: timestamp
      });

      await batch.commit();
      alert('Purchase Return successfully voided.');
      resetForm();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'purchase_returns/delete');
    }
  };

  const resetForm = () => {
    setSelectedSupplier(null);
    setReturnItems([]);
    setLoadedPurchase(null);
    setDiscount(0);
    setAdjustment(0);
    setUseVat(true);
    setSupplierSearch('');
    setItemSearch('');
    setIsEditingReturn(false);
  };

  return (
    <div className="h-full flex flex-col gap-6 p-6">
      <div className="flex justify-between items-center group">
        <div className="flex-1">
          <h1 className="text-[21px] font-bold text-high-ink tracking-tighter uppercase italic">Purchase Return Protocol</h1>
          <p className="text-[11px] font-medium text-high-ink/50 italic uppercase tracking-widest">Supply Chain Reverse Logistics</p>
        </div>
        
        <div className="flex-1 max-w-md mx-8 relative">
           <div className="relative">
             <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-high-ink/20" size={18} />
             <input 
               type="text" 
               placeholder="SEARCH PURCHASE REF (PUR-)..." 
               value={purchaseSearchQuery}
               onChange={(e) => handlePurchaseSearch(e.target.value)}
               className="w-full pl-10 pr-4 py-3 bg-high-ink/5 border border-high-ink/10 rounded-xl text-[11px] font-bold uppercase tracking-widest focus:outline-none focus:border-high-ink transition-all"
             />
              {showPurchaseResults && purchaseSearchQuery && (
                <div className="absolute top-full left-0 right-0 mt-2 bg-white border-2 border-high-ink rounded-xl shadow-2xl z-50 max-h-80 overflow-y-auto">
                  {filteredPurchases.length > 0 && (
                    <div className="p-2 bg-slate-50 text-[10px] font-black uppercase opacity-40">Purchase Records</div>
                  )}
                  {filteredPurchases.map(p => (
                    <button key={p.id} onClick={() => loadPurchaseForReturn(p)} className="w-full text-left p-4 border-b border-high-line hover:bg-high-ink/5 flex justify-between items-center">
                      <div>
                        <p className="text-xs font-bold text-high-ink">{p.purchaseNumber}</p>
                        <p className="text-[10px] opacity-40 uppercase">{p.supplierName}</p>
                      </div>
                      <span className="text-xs font-mono font-bold">{formatCurrency(p.total)}</span>
                    </button>
                  ))}
                  
                  {filteredReturns.length > 0 && (
                    <div className="p-2 bg-red-50 text-[10px] font-black uppercase opacity-40">Saved Returns (Ledger)</div>
                  )}
                  {filteredReturns.map(r => (
                    <button key={r.id} onClick={() => loadReturnForEdit(r)} className="w-full text-left p-4 border-b border-high-line hover:bg-red-50/10 flex justify-between items-center">
                      <div>
                        <p className="text-xs font-bold text-high-ink">{r.returnNumber}</p>
                        <p className="text-[10px] opacity-40 uppercase italic">From: {r.originalPurchaseNumber}</p>
                      </div>
                      <span className="text-xs font-mono font-bold text-red-600">{formatCurrency(r.total)}</span>
                    </button>
                  ))}
                </div>
              )}
           </div>
        </div>

        <div className="flex gap-3">
          {isEditingReturn && (
            <button 
              onClick={() => deleteReturn(originalReturnData)}
              className="flex items-center gap-2 bg-red-600 text-white px-6 py-2 rounded-xl text-xs font-bold hover:bg-red-700 transition-all shadow-lg cursor-pointer animate-pulse"
            >
              <Trash2 size={16} />
              VOID RETURN
            </button>
          )}
          <button onClick={resetForm} className="px-4 py-2 border border-high-ink/10 rounded-xl text-xs font-bold hover:bg-white transition-colors cursor-pointer uppercase">Abort</button>
          <div className="flex gap-1">
             <button onClick={exportLedgerToPDF} className="p-2 bg-red-50 text-red-700 border border-red-200 rounded-xl hover:bg-red-100 transition-colors" title="Export Ledger PDF"><FileDown size={18}/></button>
             <button onClick={exportReturnsToExcel} className="p-2 bg-green-50 text-green-700 border border-green-200 rounded-xl hover:bg-green-100 transition-colors" title="Export Ledger Excel"><FileSpreadsheet size={18}/></button>
          </div>
          <button onClick={saveReturn} className="flex items-center gap-2 bg-high-ink text-high-bg px-6 py-2 rounded-xl text-xs font-bold hover:opacity-90 transition-all shadow-lg cursor-pointer uppercase">
            <Save size={16} />
            {isEditingReturn ? 'Update Return' : 'Finalize Return'}
          </button>
        </div>
      </div>

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-3 gap-8 min-h-0">
        <div className="lg:col-span-2 flex flex-col gap-6 min-h-0">
           <div className="bg-white rounded-2xl border border-high-line shadow-sm p-6 space-y-4">
             <div className="flex justify-between items-start border-b border-high-line pb-4">
                <div>
                   <p className="text-[10px] font-black text-blue-600 uppercase tracking-widest mb-1 italic">Voucher From:</p>
                   {selectedSupplier ? (
                     <div className="space-y-1">
                        <h2 className="text-xl font-black text-[#141414] uppercase tracking-tighter leading-none">{selectedSupplier.name}</h2>
                        <p className="text-[10px] text-high-ink opacity-40 font-bold uppercase max-w-[200px] leading-tight">
                          {selectedSupplier.address || 'No Registered Address'}
                        </p>
                        <div className="pt-2 space-y-0.5">
                           <p className="text-[9px] font-bold text-high-ink/60 uppercase">Contact: {selectedSupplier.phone || '--'}</p>
                           <p className="text-[9px] font-bold text-high-ink/60 uppercase">Tax Ref: {selectedSupplier.taxRegistrationNumber || 'TR-00000000'}</p>
                        </div>
                     </div>
                   ) : (
                     <p className="text-xs font-bold text-slate-300 italic">Select a supplier to begin...</p>
                   )}
                </div>
                <div className="text-right">
                   <div className="p-2 bg-blue-50 rounded-lg border border-blue-100 flex items-center justify-center">
                      <Truck size={20} className="text-blue-600" />
                   </div>
                </div>
             </div>
             
             <div className="space-y-3 relative group">
               <div className="flex items-center gap-3 bg-high-ink p-3 rounded-xl border border-high-ink focus-within:ring-2 focus-within:ring-blue-500 transition-all">
                  <Truck size={18} className="text-white opacity-40" />
                  <input 
                    ref={supplierInputRef}
                    type="text" 
                    placeholder="SEARCH SUPPLIERS..."
                    value={supplierSearch}
                    onChange={(e) => { setSupplierSearch(e.target.value); setShowSuppResults(true); }}
                    onFocus={() => setShowSuppResults(true)}
                    className="bg-transparent flex-1 text-sm font-bold uppercase tracking-tight focus:outline-none text-white font-black"
                  />
                  {selectedSupplier && (
                    <button onClick={() => { setSelectedSupplier(null); setSupplierSearch(''); }} className="p-1 hover:bg-white/10 rounded-full transition-colors">
                      <X size={14} className="text-white opacity-40" />
                    </button>
                  )}
               </div>
               
               {showSuppResults && supplierSearch && (
                 <div className="absolute top-full left-0 right-0 mt-2 bg-white border border-high-line rounded-xl shadow-xl z-50 max-h-40 overflow-y-auto custom-scrollbar">
                   {filteredSupps.map(s => (
                     <button key={s.id} onClick={() => selectSupplier(s)} className="w-full text-left p-3 border-b border-high-line hover:bg-high-ink/5 flex justify-between items-center group">
                       <div>
                         <p className="text-xs font-bold text-high-ink group-hover:text-blue-600">{s.name}</p>
                         <p className="text-[9px] opacity-40 uppercase">{s.phone || 'No Contact'}</p>
                       </div>
                       <span className="text-[10px] font-black mono text-blue-600">{formatCurrency(s.currentBalance)}</span>
                     </button>
                   ))}
                 </div>
               )}

                <div className="flex bg-high-ink/5 p-1 rounded-xl gap-1">
                  {['cash', 'credit'].map((p) => (
                    <button 
                      key={p}
                      onClick={() => setPaymentType(p as 'cash' | 'credit')}
                      className={cn(
                        "flex-1 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all",
                        paymentType === p ? "bg-white text-high-ink shadow-sm border border-high-line" : "text-high-ink opacity-30 hover:opacity-100 italic"
                      )}
                    >
                      {p}
                    </button>
                  ))}
                </div>
             </div>
           </div>

              <div className="bg-high-ink/5 p-4 rounded-xl border border-high-ink/10 flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <RotateCcw className="text-high-ink/20" size={24} />
                  <div>
                    <p className="text-[10px] font-black opacity-30 uppercase tracking-[0.2em]">Original Stock Documentation</p>
                    <p className="text-sm font-black text-high-ink uppercase italic">{loadedPurchase?.purchaseNumber || 'UNMATCHED_RETURN'}</p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-[10px] font-black opacity-30 uppercase">Return Reason</p>
                  <select value={reason} onChange={e => setReason(e.target.value)} className="bg-transparent text-xs font-bold focus:outline-none border-b border-high-ink cursor-pointer">
                    <option>Stock Damaged</option>
                    <option>Incorrect Specs</option>
                    <option>Excess Stock</option>
                    <option>Expired Goods</option>
                  </select>
                </div>
              </div>

              <div className="relative">
                <div className="flex items-center gap-3 bg-high-ink/5 p-4 rounded-xl border border-high-ink/10 focus-within:border-high-ink transition-all">
                  <Search size={18} className="text-high-ink opacity-20" />
                  <input 
                    ref={itemInputRef}
                    type="text" 
                    placeholder="SCAN BARCODE OR SEARCH ITEM CATALOG TO ADD MANUALLY..." 
                    value={itemSearch}
                    onChange={(e) => { setItemSearch(e.target.value); setShowItemResults(true); }}
                    onFocus={() => setShowItemResults(true)}
                    className="bg-transparent flex-1 text-sm font-bold uppercase tracking-tight focus:outline-none"
                  />
                </div>
                {showItemResults && itemSearch && (
                  <div className="absolute top-full left-0 right-0 mt-2 bg-white border border-high-line rounded-xl shadow-xl z-50 max-h-60 overflow-y-auto">
                    {filteredItems.map(item => (
                      <button key={item.id} onClick={() => addItemManual(item)} className="w-full text-left p-3 hover:bg-high-ink/5 border-b border-high-line last:border-none flex justify-between items-center group">
                        <span className="text-xs font-bold uppercase">{item.name}</span>
                        <span className="text-[10px] font-mono text-high-ink/40">SOH: {item.currentStock}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

            <div className="bg-white rounded-2xl border border-high-line flex-1 overflow-hidden flex flex-col min-h-0">
               <div className="px-6 py-4 bg-high-ink/2 border-b border-high-line grid grid-cols-12 gap-2">
                 <div className="col-span-1 text-[10px] font-black opacity-30 uppercase tracking-widest text-center">S.No</div>
                 <div className="col-span-4 text-[10px] font-black opacity-30 uppercase tracking-widest pl-2 font-mono">Description</div>
                 <div className="col-span-1 text-[10px] font-black opacity-30 uppercase tracking-widest text-center font-mono">UOM</div>
                 <div className="col-span-1 text-[10px] font-black opacity-30 uppercase tracking-widest text-center font-mono">Qty</div>
                 <div className="col-span-1 text-[10px] font-black opacity-30 uppercase tracking-widest text-right font-mono">Cost</div>
                 <div className="col-span-1 text-[10px] font-black opacity-30 uppercase tracking-widest text-center font-mono">VAT%</div>
                 <div className="col-span-1 text-[10px] font-black opacity-30 uppercase tracking-widest text-right font-mono">VAT AMT</div>
                 <div className="col-span-2 text-[10px] font-black opacity-30 uppercase tracking-widest text-right pr-4 font-mono">Total</div>
               </div>
               <div className="flex-1 overflow-y-auto p-6 space-y-4">
                 {returnItems.map((item, idx) => (
                    <div key={item.id} className="grid grid-cols-12 gap-2 items-center pb-2 border-b border-high-line last:border-none group hover:bg-high-ink/2 transition-colors">
                      <div className="col-span-1 text-[10px] font-mono opacity-30 text-center">{idx + 1}</div>
                      <div className="col-span-4">
                        <p className="text-xs font-bold uppercase">{item.name}</p>
                        <p className="text-[9px] font-mono opacity-40 uppercase">Ref: {loadedPurchase?.purchaseNumber || 'Manual'}</p>
                      </div>
                      <div className="col-span-1 text-[10px] font-bold text-high-ink/40 uppercase text-center">{item.unit}</div>
                      <div className="col-span-1 flex justify-center">
                         <input 
                           ref={idx === returnItems.length - 1 ? lastQtyInputRef : null}
                           type="number" 
                           value={item.qty} 
                           onChange={e => updateReturnQty(item.id, Number(e.target.value))}
                           onKeyDown={(e) => {
                             if (e.key === 'Enter') {
                               e.preventDefault();
                               itemInputRef.current?.focus();
                             }
                           }}
                           className="w-full bg-high-ink/5 border border-high-line rounded-lg p-1 text-center font-black text-xs focus:outline-none focus:border-high-ink"
                         />
                      </div>
                      <div className="col-span-1 text-[10px] font-bold text-right mono">{formatCurrency(item.price).replace('$', '')}</div>
                      <div className="col-span-1 text-[10px] font-bold text-high-ink/40 text-center">{item.vatRate}%</div>
                      <div className="col-span-1 text-[10px] font-bold text-right mono text-blue-600">{formatCurrency(item.vatAmount).replace('$', '')}</div>
                      <div className="col-span-2 text-right pr-4 flex items-center justify-end gap-2 text-xs font-black mono tracking-tighter">
                         <span>{formatCurrency(item.total)}</span>
                         <button onClick={() => setReturnItems(prev => prev.filter(i => i.id !== item.id))} className="p-1 text-red-500 opacity-0 group-hover:opacity-100 transition-opacity">
                           <Trash2 size={12}/>
                         </button>
                      </div>
                    </div>
                  ))}
                {returnItems.length === 0 && (
                  <div className="h-40 flex flex-col items-center justify-center border-2 border-dashed border-high-line rounded-xl opacity-20">
                    <RotateCcw size={32} />
                    <p className="text-[9px] font-black uppercase mt-3 tracking-widest">No Returns Staged</p>
                  </div>
                )}
              </div>
           </div>
        </div>

        <div className="lg:col-span-1 space-y-6">
           <div className="bg-[#141414] p-6 rounded-2xl shadow-xl space-y-4">
              <h3 className="text-xs font-black text-white uppercase tracking-[0.2em] flex items-center gap-2 italic">
                <RotateCcw size={16} className="text-red-400" />
                Document Actions
              </h3>
              
              <button 
                 onClick={saveReturn}
                 className="w-full py-5 rounded-xl bg-blue-600 text-white text-[12px] font-black hover:bg-blue-500 transition-all uppercase tracking-[0.1em] flex items-center justify-center gap-3 cursor-pointer shadow-[0_0_20px_rgba(37,99,235,0.4)] active:scale-[0.98]"
               >
                 <Save size={18} />
                 Finalize & Save Return
               </button>

              <div className="grid grid-cols-3 gap-2">
                 <button 
                   onClick={() => printReturnVoucher()}
                   className="flex flex-col items-center justify-center gap-2 p-4 rounded-xl bg-white/5 border border-white/10 text-white hover:bg-white/10 transition-all group"
                 >
                   <Printer size={20} className="opacity-40 group-hover:opacity-100 group-hover:text-blue-400 transition-all" />
                   <span className="text-[8px] font-black uppercase tracking-widest opacity-40 group-hover:opacity-100">Print</span>
                 </button>
                 <button 
                   onClick={exportLedgerToPDF}
                   className="flex flex-col items-center justify-center gap-2 p-4 rounded-xl bg-white/5 border border-white/10 text-white hover:bg-white/10 transition-all group"
                 >
                   <FileDown size={20} className="opacity-40 group-hover:opacity-100 group-hover:text-red-400 transition-all" />
                   <span className="text-[8px] font-black uppercase tracking-widest opacity-40 group-hover:opacity-100">PDF</span>
                 </button>
                 <button 
                   onClick={exportReturnsToExcel}
                   className="flex flex-col items-center justify-center gap-2 p-4 rounded-xl bg-white/5 border border-white/10 text-white hover:bg-white/10 transition-all group"
                 >
                   <FileSpreadsheet size={20} className="opacity-40 group-hover:opacity-100 group-hover:text-green-400 transition-all" />
                   <span className="text-[8px] font-black uppercase tracking-widest opacity-40 group-hover:opacity-100">Excel</span>
                 </button>
              </div>

              <div className="pt-2">
                 <button 
                   onClick={resetForm}
                   className="w-full py-4 rounded-xl bg-orange-500 text-white text-[10px] font-black hover:bg-orange-400 transition-all uppercase tracking-[0.1em] flex items-center justify-center gap-2"
                 >
                   <RotateCcw size={16} />
                   Abort Session / Reset
                 </button>
              </div>
           </div>

           <div className="bg-white rounded-2xl border border-high-line p-6 space-y-6 shadow-sm">
             <h2 className="text-sm font-black uppercase tracking-[0.1em] border-b border-high-line pb-4 italic serif-italic">Financial Summary</h2>
             <div className="space-y-4">
                <div className="flex justify-between items-center">
                  <span className="font-bold text-high-ink opacity-40 uppercase tracking-widest text-[9px]">Subtotal:</span>
                  <span className="mono font-bold text-sm tracking-tighter">{formatCurrency(subtotal)}</span>
                </div>
                
                <div className="flex justify-between items-center text-blue-600">
                  <div className="flex items-center gap-2">
                    <input 
                      type="checkbox" 
                      id="vat-toggle"
                      checked={useVat}
                      onChange={(e) => setUseVat(e.target.checked)}
                      className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                    />
                    <label htmlFor="vat-toggle" className="font-bold uppercase tracking-widest text-[9px] cursor-pointer">VAT Total ({settings.vatRate}%):</label>
                  </div>
                  <span className="mono font-bold text-sm">{formatCurrency(totalVat)}</span>
                </div>

                <div className="flex justify-between items-center group/disc">
                  <label className="font-bold text-high-ink opacity-40 uppercase tracking-widest text-[9px] cursor-pointer hover:opacity-100">Discount:</label>
                  <input 
                    type="number" 
                    value={discount} 
                    onChange={e => setDiscount(Number(e.target.value))}
                    className="w-24 bg-transparent text-right mono font-bold text-sm focus:outline-none border-b border-dashed border-transparent focus:border-high-ink"
                  />
                </div>

                <div className="flex justify-between items-center group/adj border-b border-high-line pb-4">
                  <label className="font-bold text-high-ink opacity-40 uppercase tracking-widest text-[9px] cursor-pointer hover:opacity-100">Adjustment:</label>
                  <input 
                    type="number" 
                    value={adjustment} 
                    onChange={e => setAdjustment(Number(e.target.value))}
                    className="w-24 bg-transparent text-right mono font-bold text-sm focus:outline-none border-b border-dashed border-transparent focus:border-high-ink"
                  />
                </div>

                <div className="pt-2 flex justify-between items-center">
                   <span className="text-sm font-black text-blue-600 uppercase tracking-tighter italic">Net Payable:</span>
                   <span className="text-2xl font-black text-blue-700 tracking-tighter mono">{formatCurrency(total)}</span>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-[9px] font-bold text-slate-900/60 uppercase leading-relaxed text-center italic">
                   {amountToWords(total)} Only
                </div>
             </div>
           </div>

           {isEditingReturn && (
             <div className="bg-red-50 border-2 border-red-200 p-4 rounded-xl space-y-3">
               <p className="text-[10px] font-black text-red-700 uppercase tracking-widest text-center">Security Zone</p>
               <button 
                 onClick={() => deleteReturn(originalReturnData)}
                 className="w-full py-3 bg-red-600 text-white rounded-lg text-xs font-black uppercase tracking-widest hover:bg-red-700 transition-all flex items-center justify-center gap-2"
               >
                 <Trash2 size={16} />
                 Void & Delete Return Record
               </button>
               <p className="text-[8px] font-bold text-red-900/40 text-center uppercase tracking-tighter leading-tight">
                 Stock will be added back and supplier balance will be adjusted accordingly.
               </p>
             </div>
           )}

           <div className="bg-white rounded-2xl border border-high-line overflow-hidden flex flex-col max-h-[400px]">
             <div className="p-4 bg-high-ink/5 border-b border-high-line flex justify-between items-center shrink-0">
               <h3 className="text-[10px] font-black uppercase tracking-widest">Recent Ledger</h3>
               <History size={14} className="opacity-30" />
             </div>
             <div className="flex-1 overflow-y-auto">
               {allReturns.map(ret => (
                 <div key={ret.id} className="p-4 border-b border-high-line hover:bg-high-ink/2 transition-colors flex justify-between items-center group">
                   <div>
                     <p className="text-xs font-bold text-high-ink">{ret.returnNumber}</p>
                     <p className="text-[9px] opacity-40 uppercase truncate max-w-[120px]">{ret.supplierName}</p>
                   </div>
                   <div className="flex items-center gap-2">
                      <span className="text-[11px] font-black">{formatCurrency(ret.total)}</span>
                      <div className="flex gap-1">
                        <button onClick={() => loadReturnForEdit(ret)} className="p-1 bg-blue-50 text-blue-600 rounded hover:bg-blue-100 transition-colors" title="Edit Return"><History size={14}/></button>
                        <button onClick={() => deleteReturn(ret)} className="p-1 bg-red-50 text-red-600 rounded hover:bg-red-100 transition-colors" title="Void Return"><Trash2 size={14}/></button>
                      </div>
                   </div>
                 </div>
               ))}
             </div>
          </div>
        </div>
      </div>
    </div>
  );
}
