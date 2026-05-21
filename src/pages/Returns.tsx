import React, { useState, useEffect, useRef } from 'react';
import { collection, onSnapshot, addDoc, query, orderBy, writeBatch, doc, getDocs, where, getDoc, limit, serverTimestamp } from '../lib/firebase';
import { db } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { Plus, Trash2, Save, X, Search, FileText, User, ShoppingBag, Receipt, Calculator, Printer, FileDown, Table, History, RotateCcw, ArrowLeft, FileSpreadsheet } from 'lucide-react';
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
interface ReturnItem { 
  id: string; 
  name: string; 
  nameAr?: string; 
  qty: number; // Qty being returned
  originalQty: number; // Qty in original invoice
  price: number; 
  total: number; 
  unit: string; 
  vatRate: number;
  vatAmount: number;
}

export function Returns({ setView }: { setView: (v: string) => void }) {
  const { user } = useAuth();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [returnItems, setReturnItems] = useState<ReturnItem[]>([]);
  const [paymentType, setPaymentType] = useState<'cash' | 'credit'>('cash');
  const [reason, setReason] = useState('Damaged / Defective');
  const [discount, setDiscount] = useState(0);
  const [adjustment, setAdjustment] = useState(0);
  const [useVat, setUseVat] = useState(true);
  
  const [allInvoices, setAllInvoices] = useState<any[]>([]);
  const [allReturns, setAllReturns] = useState<any[]>([]);
  const [invoiceSearchQuery, setInvoiceSearchQuery] = useState('');
  const [showInvoiceResults, setShowInvoiceResults] = useState(false);
  const [loadedInvoice, setLoadedInvoice] = useState<any>(null);

  const [isEditingReturn, setIsEditingReturn] = useState(false);
  const [editingReturnId, setEditingReturnId] = useState<string | null>(null);
  const [originalReturnData, setOriginalReturnData] = useState<any>(null);

  const [customerSearch, setCustomerSearch] = useState('');
  const [itemSearch, setItemSearch] = useState('');
  const [showCustResults, setShowCustResults] = useState(false);
  const [showItemResults, setShowItemResults] = useState(false);

  // Focus Refs for Keyboard Workflow
  const customerInputRef = useRef<HTMLInputElement>(null);
  const itemInputRef = useRef<HTMLInputElement>(null);
  const reasonSelectRef = useRef<HTMLSelectElement>(null);
  const invoiceInputRef = useRef<HTMLInputElement>(null);
  const lastQtyInputRef = useRef<HTMLInputElement>(null);

  // Navigation State
  const [activeCustIdx, setActiveCustIdx] = useState(0);
  const [activeItemIdx, setActiveItemIdx] = useState(0);
  const [activeInvIdx, setActiveInvIdx] = useState(0);

  const [settings, setSettings] = useState({
    companyName: 'IQ TRADE COMPANY',
    companyAddress: 'Distribution & Logistics Node',
    companyEmail: '',
    companyPhone: '',
    companyTin: '',
    vatRate: 5,
    lastReturnNumber: 1000
  });

  useEffect(() => {
    const qC = query(collection(db, 'customers'), orderBy('name'));
    const unsubscribeC = onSnapshot(qC, (s) => setCustomers(s.docs.map(d => ({ id: d.id, ...d.data() } as Customer))), (error) => {
      handleFirestoreError(error, OperationType.LIST, 'customers');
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
          lastReturnNumber: data.lastReturnNumber || 1000
        });
      }
    }, (error) => {
      console.error("Error syncing settings:", error);
    });

    const qInvoices = query(collection(db, 'invoices'), orderBy('createdAt', 'desc'), limit(300));
    const unsubscribeInvoices = onSnapshot(qInvoices, (snapshot) => {
      setAllInvoices(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    }, (error) => console.error("Invoices sync error:", error));

    const qReturns = query(collection(db, 'returns'), orderBy('createdAt', 'desc'), limit(300));
    const unsubscribeReturns = onSnapshot(qReturns, (snapshot) => {
      setAllReturns(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    }, (error) => console.error("Returns sync error:", error));
    
    return () => { unsubscribeC(); unsubscribeI(); unsubscribeS(); unsubscribeInvoices(); unsubscribeReturns(); };
  }, []);

  const subtotal = returnItems.reduce((sum, item) => sum + (item.price * item.qty), 0);
  const totalVat = useVat ? returnItems.reduce((sum, item) => sum + item.vatAmount, 0) : 0;
  const total = subtotal + totalVat - discount + adjustment;

  const handleInvoiceSearch = (val: string) => {
    setInvoiceSearchQuery(val);
    setShowInvoiceResults(val.length > 0);
    setActiveInvIdx(0);
  };

  const filteredInvoices = allInvoices.filter(inv => {
    if (!invoiceSearchQuery) return false;
    const queryStr = invoiceSearchQuery.toLowerCase();
    return (
      inv.invoiceNumber.toLowerCase().includes(queryStr) ||
      inv.customerName.toLowerCase().includes(queryStr)
    );
  }).slice(0, 10);

  const filteredReturns = allReturns.filter(ret => {
    if (!invoiceSearchQuery) return false;
    const queryStr = invoiceSearchQuery.toLowerCase();
    return (
      ret.returnNumber.toLowerCase().includes(queryStr) ||
      ret.customerName.toLowerCase().includes(queryStr)
    );
  }).slice(0, 10);

  const filteredCusts = customers.filter(c => c.name.toLowerCase().includes(customerSearch.toLowerCase()));
  const filteredItems = items.filter(i => i.name.toLowerCase().includes(itemSearch.toLowerCase()) || i.code.includes(itemSearch)).slice(0, 10);

  const deleteReturn = async (ret: any) => {
    if (!window.confirm(`ARE YOU ABSOLUTELY SURE YOU WANT TO VOID RETURN ${ret.returnNumber}? THIS ACTION CANNOT BE UNDONE.`)) return;

    try {
      const batch = writeBatch(db);
      const timestamp = serverTimestamp();

      // 1. Revert Stock (Decrease stock because we are "un-returning" items)
      for (const item of ret.items) {
        if (item.qty > 0) {
          const itemRef = doc(db, 'items', item.id);
          const itemDoc = await getDoc(itemRef);
          if (itemDoc.exists()) {
            batch.update(itemRef, { 
              currentStock: Math.max(0, (itemDoc.data().currentStock || 0) - item.qty),
              updatedAt: timestamp 
            });
          }
        }
      }

      // 2. Revert Balance (Increase balance because customer was refunded, now they owe it back)
      if (ret.paymentType === 'credit') {
        const cRef = doc(db, 'customers', ret.customerId);
        const cDoc = await getDoc(cRef);
        if (cDoc.exists()) {
          batch.update(cRef, { currentBalance: (cDoc.data().currentBalance || 0) + ret.total });
        }
      }

      // 3. Delete Document
      batch.delete(doc(db, 'returns', ret.id));

      // 4. Record Void Transaction
      const txRef = doc(collection(db, 'transactions'));
      batch.set(txRef, {
        date: timestamp,
        type: 'debit',
        amount: ret.total,
        reference: `VOID-${ret.returnNumber}`,
        description: `Voided Sales Return ${ret.returnNumber} for ${ret.customerName}`,
        createdAt: timestamp
      });

      await batch.commit();
      alert('Return successfully voided and removed from ledger.');
      resetForm();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'returns/delete');
    }
  };

  const loadInvoiceForReturn = (invoice: any) => {
    const customer = customers.find(c => c.id === invoice.customerId);
    if (customer) {
      setSelectedCustomer(customer);
      setCustomerSearch(customer.name);
    } else {
      setSelectedCustomer({ 
        id: invoice.customerId, 
        name: invoice.customerName, 
        currentBalance: 0 
      } as Customer);
      setCustomerSearch(invoice.customerName);
    }

    const itemsForReturn: ReturnItem[] = invoice.items.map((item: any) => ({
      ...item,
      originalQty: item.qty,
      qty: 0,
      vatAmount: 0,
      total: 0
    }));

    setReturnItems(itemsForReturn);
    setPaymentType(invoice.paymentType);
    setLoadedInvoice(invoice);
    setIsEditingReturn(false);
    setShowInvoiceResults(false);
    setInvoiceSearchQuery('');
    setTimeout(() => itemInputRef.current?.focus(), 100);
  };

  const loadReturnForEdit = (ret: any) => {
    const customer = customers.find(c => c.id === ret.customerId);
    if (customer) {
      setSelectedCustomer(customer);
      setCustomerSearch(customer.name);
    } else {
      setSelectedCustomer({ id: ret.customerId, name: ret.customerName, currentBalance: 0 } as Customer);
      setCustomerSearch(ret.customerName);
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
    setLoadedInvoice(ret.originalInvoiceId !== 'MANUAL' ? { id: ret.originalInvoiceId, invoiceNumber: ret.originalInvoiceNumber } : null);
    
    setIsEditingReturn(true);
    setEditingReturnId(ret.id);
    setOriginalReturnData(ret);
    
    setShowInvoiceResults(false);
    setInvoiceSearchQuery('');
    setTimeout(() => itemInputRef.current?.focus(), 100);
    alert(`Loaded Return Voucher ${ret.returnNumber} for Editing.`);
  };

  const printReturnInvoice = (vNum?: string) => {
    if (returnItems.length === 0) return alert('No items to print.');
    
    const displayNum = vNum || (isEditingReturn ? originalReturnData?.returnNumber : 'DRAFT');
    const doc = new jsPDF();
    const margin = 15;
    const invNo = displayNum;

    // Header Design
    doc.setFillColor(185, 28, 28); // Corporate Red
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
    doc.text("SALES RETURN", 196, 20, { align: 'right' });
    doc.setFontSize(10);
    doc.text(invNo, 196, 28, { align: 'right' });

    // Banner
    doc.setFillColor(241, 245, 249);
    doc.rect(0, 45, 210, 12, 'F');
    doc.setTextColor(71, 85, 105);
    doc.setFontSize(9);
    doc.text(`DOCUMENT DATE: ${new Date().toLocaleString()}`, 14, 52.5);
    doc.text(`PAYMENT TYPE: ${paymentType.toUpperCase()} REFUND`, 196, 52.5, { align: 'right' });

    // Partner Info
    doc.setTextColor(0, 0, 0);
    doc.setFontSize(10);
    doc.setFont("helvetica", "bold");
    doc.text("RETURN FROM:", 14, 70);
    
    doc.setFontSize(14);
    doc.text(selectedCustomer?.name.toUpperCase() || "MANUAL CUSTOMER", 14, 78, { maxWidth: 120 });
    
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
    doc.text("RETURN DETAILS:", 140, 70);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text(`Reference Inv: ${loadedInvoice?.invoiceNumber || 'Manual'}`, 140, 78);
    doc.text(`Reason: ${reason}`, 140, 83);
    doc.text(`Total Items: ${returnItems.reduce((s, i) => s + i.qty, 0)}`, 140, 88);

    autoTable(doc, {
      startY: Math.max(leftY, 105),
      head: [['S.No', 'Description', 'Barcode', 'Code', 'Unit', 'Qty', 'Price', 'VAT', 'Total']],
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
      headStyles: { 
        fillColor: [185, 28, 28] as any,
        textColor: [255, 255, 255] as any,
        fontSize: 10,
        fontStyle: 'bold'
      },
      styles: { fontSize: 9 },
      columnStyles: {
        0: { cellWidth: 15 },
        1: { cellWidth: 'auto' },
        2: { cellWidth: 20, halign: 'center' },
        3: { cellWidth: 25, halign: 'right' },
        4: { cellWidth: 25, halign: 'right' },
        5: { cellWidth: 25, halign: 'right' }
      }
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
    doc.text('NET REFUND:', summaryX, finalY);
    doc.text(formatCurrency(total), valueX, finalY, { align: 'right' });
    
    finalY += 20;
    doc.setFontSize(9);
    doc.setFont('helvetica', 'italic');
    doc.text(`Authorized by:  ........................................`, margin, finalY);

    doc.save(`RETURN_${displayNum}.pdf`);
  };

  const exportReturnReport = () => {
    if (allReturns.length === 0) return alert('No return data in ledger.');
    const sheetData = allReturns.map(r => ({
      'Return #': r.returnNumber,
      'Date': new Date(r.date).toLocaleDateString(),
      'Inv Ref': r.originalInvoiceNumber,
      'Customer': r.customerName,
      'Subtotal': r.subTotal,
      'VAT': r.vat,
      'Total': r.total,
      'Reason': r.reason,
      'Settlement': r.paymentType
    }));
    const ws = XLSX.utils.json_to_sheet(sheetData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Returns Report");
    XLSX.writeFile(wb, "Sales_Return_Report.xlsx");
  };

  const exportLedgerToPDF = () => {
    const doc = new jsPDF();
    doc.setFontSize(20);
    doc.text(`SALES RETURNS LEDGER`, 15, 20);
    doc.setFontSize(10);
    doc.text(`Generated on: ${new Date().toLocaleString()}`, 15, 28);

    autoTable(doc, {
      startY: 35,
      head: [['Return #', 'Date', 'Customer', 'Total', 'Reason']],
      body: allReturns.map(r => [
        r.returnNumber,
        new Date(r.date).toLocaleDateString(),
        r.customerName,
        formatCurrency(r.total),
        r.reason
      ]),
      theme: 'grid',
      headStyles: { fillColor: [185, 28, 28] }
    });

    doc.save(`Sales_Returns_Ledger.pdf`);
  };

  const selectCustomer = (c: Customer) => {
    setSelectedCustomer(c);
    setCustomerSearch(c.name);
    setShowCustResults(false);
    // After selecting customer, focus the items bar
    setTimeout(() => itemInputRef.current?.focus(), 50);
  };

  const addItemManual = (item: Item) => {
    const existing = returnItems.find(i => i.id === item.id);
    if (existing) {
      updateReturnQty(item.id, existing.qty + 1);
    } else {
      const rowSubtotal = item.salePrice;
      const rowVat = rowSubtotal * (settings.vatRate / 100);
      setReturnItems([...returnItems, {
        id: item.id,
        name: item.name,
        nameAr: item.nameAr,
        qty: 1,
        originalQty: 99999,
        price: item.salePrice,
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

  const removeItem = (id: string) => {
    setReturnItems(returnItems.filter(i => i.id !== id));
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
    if (!selectedCustomer) return alert('Please select a customer.');
    const itemsToReturn = returnItems.filter(i => i.qty > 0);
    if (itemsToReturn.length === 0) return alert('No items specified for return.');

    try {
      const batch = writeBatch(db);
      const timestamp = serverTimestamp();
      
      let returnRef;
      let returnNumber;
      let currentNumber = settings.lastReturnNumber;

      if (isEditingReturn && editingReturnId) {
        returnRef = doc(db, 'returns', editingReturnId);
        returnNumber = originalReturnData.returnNumber;

        // Revert Stock
        for (const item of originalReturnData.items) {
          const itemRef = doc(db, 'items', item.id);
          const iDoc = await getDoc(itemRef);
          if (iDoc.exists()) batch.update(itemRef, { currentStock: (iDoc.data().currentStock || 0) - item.qty });
        }
        // Revert Balance
        if (originalReturnData.paymentType === 'credit') {
          const cRef = doc(db, 'customers', originalReturnData.customerId);
          const cDoc = await getDoc(cRef);
          if (cDoc.exists()) batch.update(cRef, { currentBalance: (cDoc.data().currentBalance || 0) + originalReturnData.total });
        }
      } else {
        const settingsSnap = await getDoc(doc(db, 'settings', 'global'));
        if (settingsSnap.exists()) currentNumber = settingsSnap.data().lastReturnNumber || settings.lastReturnNumber;
        currentNumber += 1;
        returnNumber = `SRT-${currentNumber}`;
        returnRef = doc(collection(db, 'returns'));

        const settingsRef = doc(db, 'settings', 'global');
        batch.set(settingsRef, { lastReturnNumber: currentNumber }, { merge: true });
        setSettings(prev => ({ ...prev, lastReturnNumber: currentNumber }));
      }

      batch.set(returnRef, {
        returnNumber,
        originalInvoiceId: loadedInvoice?.id || 'MANUAL',
        originalInvoiceNumber: loadedInvoice?.invoiceNumber || 'MANUAL',
        date: isEditingReturn ? originalReturnData.date : timestamp,
        customerId: selectedCustomer.id,
        customerName: selectedCustomer.name,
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
        isManual: !loadedInvoice
      }, { merge: true });

      // Apply New Stock
      for (const item of itemsToReturn) {
        const itemRef = doc(db, 'items', item.id);
        const iDoc = await getDoc(itemRef);
        if (iDoc.exists()) batch.update(itemRef, { currentStock: (iDoc.data().currentStock || 0) + item.qty });
      }

      // Apply New Balance
      if (paymentType === 'credit') {
        const cRef = doc(db, 'customers', selectedCustomer.id);
        const cDoc = await getDoc(cRef);
        if (cDoc.exists()) batch.update(cRef, { currentBalance: (cDoc.data().currentBalance || 0) - total });
      }

      const txRef = doc(collection(db, 'transactions'));
      batch.set(txRef, {
        date: timestamp,
        type: paymentType === 'cash' ? 'debit' : 'credit', 
        amount: total,
        reference: returnNumber,
        description: `${isEditingReturn ? 'Updated' : 'Processed'} Return for ${selectedCustomer.name}`,
        createdAt: timestamp,
        isEdit: isEditingReturn
      });

      await batch.commit();
      alert(`Return ${returnNumber} ${isEditingReturn ? 'Updated' : 'Processed'} Successfully`);
      
      // Auto-Print the finalized voucher
      printReturnInvoice(returnNumber);
      
      resetForm();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'returns/save');
    }
  };

  const resetForm = () => {
    setSelectedCustomer(null);
    setReturnItems([]);
    setLoadedInvoice(null);
    setReason('Damaged / Defective');
    setDiscount(0);
    setAdjustment(0);
    setUseVat(true);
    setCustomerSearch('');
    setItemSearch('');
    setIsEditingReturn(false);
    setEditingReturnId(null);
    setOriginalReturnData(null);
  };


  return (
    <div className="h-full flex flex-col gap-6 p-6">
      <div className="flex justify-between items-center">
        <div className="flex-1">
          <h1 className="text-[21px] font-bold text-[#141414] tracking-tighter uppercase italic">{settings.companyName}</h1>
          <p className="text-[11px] font-medium text-[#141414]/50 italic uppercase tracking-widest">{isEditingReturn ? `EDITING RETURN: ${originalReturnData?.returnNumber}` : 'MANUAL RETURN MODE'}</p>
        </div>
        
        {/* Unified Search: Search Invoices to Return or Existing Returns to Edit */}
        <div className="flex-1 max-w-md mx-8 relative">
          <div className="relative group">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-red-600 opacity-40 group-focus-within:opacity-100 transition-opacity" size={18} />
            <input 
              ref={invoiceInputRef}
              type="text" 
              placeholder="SEARCH INVOICE (INV-) OR RETURN (SRT-)..."
              value={invoiceSearchQuery}
              onChange={(e) => handleInvoiceSearch(e.target.value)}
              onKeyDown={(e) => {
                const totalResults = filteredInvoices.length + filteredReturns.length;
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setActiveInvIdx(i => (i + 1) % totalResults);
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setActiveInvIdx(i => (i - 1 + totalResults) % totalResults);
                } else if (e.key === 'Enter' && totalResults > 0) {
                  if (activeInvIdx < filteredReturns.length) {
                    loadReturnForEdit(filteredReturns[activeInvIdx]);
                  } else {
                    loadInvoiceForReturn(filteredInvoices[activeInvIdx - filteredReturns.length]);
                  }
                }
              }}
              className="w-full pl-10 pr-4 py-3 bg-red-50 border-2 border-red-200 rounded-2xl text-[11px] font-black uppercase tracking-widest focus:outline-none focus:border-red-500 focus:bg-white transition-all placeholder:text-red-900/20"
            />
            {showInvoiceResults && invoiceSearchQuery && (
              <div className="absolute top-full left-0 right-0 mt-2 bg-white border-2 border-red-500 rounded-2xl shadow-2xl z-[100] max-h-80 overflow-y-auto">
                {/* Section: Existing Returns */}
                {filteredReturns.length > 0 && (
                  <div className="p-2 bg-slate-50 border-b border-high-line">
                    <p className="text-[9px] font-black uppercase tracking-[0.2em] text-slate-400 pl-2">Return Ledger (Edit existing)</p>
                  </div>
                )}
                {filteredReturns.map((ret, idx) => (
                  <button 
                    key={ret.id} 
                    onClick={() => loadReturnForEdit(ret)}
                    className={cn(
                      "w-full text-left p-4 border-b border-red-50 last:border-none hover:bg-red-50 transition-colors flex justify-between items-center group",
                      activeInvIdx === idx && "bg-red-50 ring-2 ring-red-500 ring-inset"
                    )}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-black text-red-600">{ret.returnNumber}</span>
                        <span className="text-[10px] font-bold opacity-30">|</span>
                        <span className="text-[10px] font-bold opacity-40">{new Date(ret.date).toLocaleDateString()}</span>
                      </div>
                      <p className="text-sm font-bold uppercase tracking-tighter mt-1">{ret.customerName}</p>
                    </div>
                    <div className="text-right">
                      <span className="text-xs font-black text-slate-800 italic">{formatCurrency(ret.total)}</span>
                      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-all">
                        <span className="text-[8px] font-black text-red-600 uppercase italic">Edit Voucher</span>
                        <History size={10} className="text-red-600" />
                      </div>
                    </div>
                  </button>
                ))}

                {/* Section: Invoices to Return */}
                {filteredInvoices.length > 0 && (
                  <div className="p-2 bg-slate-50 border-b border-high-line">
                    <p className="text-[9px] font-black uppercase tracking-[0.2em] text-slate-400 pl-2">Sales Ledger (Link to new return)</p>
                  </div>
                )}
                {filteredInvoices.map((inv, idx) => {
                  const actualIdx = idx + filteredReturns.length;
                  return (
                    <button 
                      key={inv.id} 
                      onClick={() => loadInvoiceForReturn(inv)}
                      className={cn(
                        "w-full text-left p-4 border-b border-red-50 last:border-none hover:bg-slate-50 transition-colors flex justify-between items-center group",
                        activeInvIdx === actualIdx && "bg-slate-50 ring-2 ring-blue-500 ring-inset"
                      )}
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-black text-blue-600">{inv.invoiceNumber}</span>
                          <span className="text-[10px] font-bold opacity-40">| {new Date(inv.date).toLocaleDateString()}</span>
                        </div>
                        <p className="text-sm font-bold uppercase tracking-tighter mt-1">{inv.customerName}</p>
                      </div>
                      <div className="text-right">
                        <span className="text-xs font-black text-slate-600 italic">{formatCurrency(inv.total)}</span>
                        <div className="flex items-center gap-1 opacity-10 group-hover:opacity-100">
                          <span className="text-[8px] font-black text-blue-600 uppercase italic">Link Invoice</span>
                          <Plus size={10} className="text-blue-600" />
                        </div>
                      </div>
                    </button>
                  );
                })}

                {filteredInvoices.length === 0 && filteredReturns.length === 0 && (
                  <div className="p-8 text-center text-[10px] font-bold opacity-30 uppercase tracking-widest italic font-black">
                    No results for "{invoiceSearchQuery}"
                  </div>
                )}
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
          <button onClick={resetForm} className="px-4 py-2 border border-[#141414]/10 rounded-xl text-xs font-bold hover:bg-white transition-colors cursor-pointer uppercase font-black">Abort</button>
          <div className="flex gap-1">
             <button onClick={exportLedgerToPDF} className="p-2 bg-red-50 text-red-700 border border-red-200 rounded-xl hover:bg-red-100 transition-colors" title="Export Ledger PDF"><FileDown size={18}/></button>
             <button onClick={exportReturnReport} className="p-2 bg-green-50 text-green-700 border border-green-200 rounded-xl hover:bg-green-100 transition-colors" title="Export Ledger Excel"><FileSpreadsheet size={18}/></button>
          </div>
          <button onClick={saveReturn} className="flex items-center gap-2 bg-red-700 text-white px-6 py-2 rounded-xl text-xs font-bold hover:bg-red-600 transition-all shadow-lg cursor-pointer border-2 border-red-900 uppercase">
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
                   <p className="text-[10px] font-black text-blue-600 uppercase tracking-widest mb-1 italic">Voucher To:</p>
                   {selectedCustomer ? (
                     <div className="space-y-1">
                        <h2 className="text-xl font-black text-[#141414] uppercase tracking-tighter leading-none">{selectedCustomer.name}</h2>
                        <p className="text-[10px] text-high-ink opacity-40 font-bold uppercase max-w-[200px] leading-tight">
                          {selectedCustomer.address || 'No Address Provided'}
                        </p>
                        <div className="pt-2 space-y-0.5">
                           <p className="text-[9px] font-bold text-high-ink/60 uppercase">Contact: {selectedCustomer.phone || '--'}</p>
                           <p className="text-[9px] font-bold text-high-ink/60 uppercase">Tax Ref: {selectedCustomer.taxRegistrationNumber || 'OM-0000000'}</p>
                        </div>
                     </div>
                   ) : (
                     <p className="text-xs font-bold text-slate-300 italic">Select a customer to begin...</p>
                   )}
                </div>
                <div className="text-right">
                   <div className="p-2 bg-blue-50 rounded-lg border border-blue-100 flex items-center justify-center">
                      <User size={20} className="text-blue-600" />
                   </div>
                </div>
             </div>
             
             <div className="space-y-3 relative group">
               <div className="flex items-center gap-3 bg-high-ink p-3 rounded-xl border border-high-ink focus-within:ring-2 focus-within:ring-blue-500 transition-all">
                  <User size={18} className="text-white opacity-40" />
                  <input 
                    ref={customerInputRef}
                    type="text" 
                    placeholder="SEARCH REG. CUSTOMERS..." 
                    value={customerSearch}
                    onChange={(e) => { setCustomerSearch(e.target.value); setShowCustResults(true); setActiveCustIdx(0); }}
                    onFocus={() => setShowCustResults(true)}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        setActiveCustIdx(i => (i + 1) % (filteredCusts.length || 1));
                      } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        setActiveCustIdx(i => (i - 1 + filteredCusts.length) % (filteredCusts.length || 1));
                      } else if (e.key === 'Enter' && filteredCusts.length > 0) {
                        selectCustomer(filteredCusts[activeCustIdx]);
                      }
                    }}
                    className="bg-transparent flex-1 text-sm font-bold uppercase tracking-tight focus:outline-none text-white font-black"
                  />
                  {selectedCustomer && (
                    <button onClick={() => { setSelectedCustomer(null); setCustomerSearch(''); }} className="p-1 hover:bg-white/10 rounded-full transition-colors">
                      <X size={14} className="text-white opacity-40" />
                    </button>
                  )}
               </div>
               
               {showCustResults && customerSearch && (
                 <div className="absolute top-full left-0 right-0 mt-2 bg-white border border-high-line rounded-xl shadow-xl z-50 max-h-40 overflow-y-auto custom-scrollbar">
                   {filteredCusts.map((c, idx) => (
                     <button key={c.id} onClick={() => selectCustomer(c)} className={cn("w-full text-left p-3 border-b border-high-line flex justify-between items-center group", activeCustIdx === idx ? "bg-blue-50 border-l-4 border-blue-600" : "hover:bg-high-ink/5")}>
                       <div>
                         <p className="text-xs font-bold text-high-ink group-hover:text-blue-600">{c.name}</p>
                         <p className="text-[9px] opacity-40 uppercase">{c.phone || 'No Phone'}</p>
                       </div>
                       <span className="text-[10px] font-black mono text-blue-600">{formatCurrency(c.currentBalance)}</span>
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
                        paymentType === p ? "bg-white text-[#141414] shadow-sm border border-high-line" : "text-high-ink opacity-30 hover:opacity-100 italic"
                      )}
                    >
                      {p}
                    </button>
                  ))}
                </div>
             </div>
           </div>
            
            <div className="grid grid-cols-2 gap-6 pb-2 border-b border-high-line">
              <div>
                <label className="text-[10px] font-bold text-high-ink opacity-40 uppercase block mb-1">Return Condition / Reason</label>
                <select 
                  ref={reasonSelectRef}
                  value={reason} 
                  onChange={(e) => setReason(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      itemInputRef.current?.focus();
                    }
                  }}
                  className="w-full bg-high-ink/5 border border-high-ink/10 rounded-xl px-4 py-3 text-sm font-bold focus:outline-none focus:border-red-500"
                >
                  <option>Damaged / Defective</option>
                  <option>Wrong Item Shipped</option>
                  <option>Customer Dissatisfied</option>
                  <option>Expired Stock</option>
                  <option>Other / Refurbish</option>
                </select>
              </div>
              <div className="flex items-end bg-blue-50 p-4 rounded-xl border border-blue-100">
                 <div className="flex-1">
                   <p className="text-[9px] font-black text-blue-600 uppercase">Original Reference</p>
                   <p className="text-xs font-black uppercase italic opacity-60">{loadedInvoice?.invoiceNumber || '---'}</p>
                 </div>
                 <div className="text-right text-[10px] uppercase font-bold text-blue-900/40">
                   {loadedInvoice ? 'LINKED_TO_LEDGER' : 'UNLINKED_RETURN'}
                 </div>
              </div>
            </div>

            {/* Manual Item Search */}
            <div className="relative group">
                <p className="text-[10px] font-black opacity-30 uppercase tracking-widest mb-1">Asset Catalog Lookup</p>
                <div className="flex items-center gap-3 bg-high-ink/5 p-4 rounded-xl border border-high-ink/10 focus-within:border-red-500 transition-all">
                  <Search size={18} className="text-high-ink opacity-20" />
                  <input 
                    ref={itemInputRef}
                    type="text" 
                    placeholder="SCAN BARCODE OR TYPE ITEM NAME TO ADD MANUALLY..." 
                    value={itemSearch}
                    onChange={(e) => { setItemSearch(e.target.value); setShowItemResults(true); setActiveItemIdx(0); }}
                    onFocus={() => setShowItemResults(true)}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        setActiveItemIdx(i => (i + 1) % filteredItems.length);
                      } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        setActiveItemIdx(i => (i - 1 + filteredItems.length) % filteredItems.length);
                      } else if (e.key === 'Enter' && filteredItems.length > 0) {
                        addItemManual(filteredItems[activeItemIdx]);
                      }
                    }}
                    className="bg-transparent flex-1 text-sm font-bold uppercase tracking-tight focus:outline-none"
                  />
                  <ShoppingBag size={18} className="text-high-ink opacity-10" />
                </div>
                
                {showItemResults && itemSearch && (
                  <div className="absolute top-full left-0 right-0 mt-2 bg-white border-2 border-red-500 rounded-2xl shadow-2xl z-[100] max-h-80 overflow-y-auto">
                    {filteredItems.map((item, idx) => (
                      <button 
                        key={item.id} 
                        onClick={() => addItemManual(item)}
                        className={cn(
                          "w-full text-left p-4 border-b border-red-50 last:border-none hover:bg-red-50 transition-colors flex justify-between items-center group",
                          activeItemIdx === idx && "bg-red-50 ring-2 ring-red-500 ring-inset"
                        )}
                      >
                        <div>
                          <p className="text-sm font-bold uppercase tracking-tighter">{item.name}</p>
                          <p className="text-[10px] text-blue-600 font-bold uppercase mt-0.5">Stock available: {item.currentStock} {item.unit}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-black mono text-slate-800">{formatCurrency(item.salePrice)}</p>
                          <span className="text-[9px] font-black text-red-600 uppercase italic opacity-0 group-hover:opacity-100 transition-opacity">Click to Return</span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
            </div>

            <div className="bg-white rounded-2xl border border-[#141414]/5 shadow-sm flex-1 overflow-hidden flex flex-col min-h-0">
            <div className="px-6 py-4 bg-red-50 border-b border-red-100 grid grid-cols-12 gap-2">
              <div className="col-span-1 text-[10px] font-bold text-red-900/40 uppercase tracking-widest text-center">S.No</div>
              <div className="col-span-4 text-[10px] font-bold text-red-900/40 uppercase tracking-widest text-left pl-2">Description</div>
              <div className="col-span-1 text-[10px] font-bold text-red-900/40 uppercase tracking-widest text-center">UOM</div>
              <div className="col-span-1 text-[10px] font-bold text-red-900/40 uppercase tracking-widest text-center">Qty</div>
              <div className="col-span-1 text-[10px] font-bold text-red-900/40 uppercase tracking-widest text-right">Price</div>
              <div className="col-span-1 text-[10px] font-bold text-red-900/40 uppercase tracking-widest text-center">VAT%</div>
              <div className="col-span-1 text-[10px] font-bold text-red-900/40 uppercase tracking-widest text-right">VAT AMT</div>
              <div className="col-span-2 text-[10px] font-bold text-red-900/40 uppercase tracking-widest text-right pr-4">Total</div>
            </div>
            <div className="flex-1 overflow-y-auto custom-scrollbar p-6 space-y-4">
              <AnimatePresence initial={false}>
                {returnItems.map((item, index) => (
                  <motion.div 
                    key={item.id} 
                    initial={{ height: 0, opacity: 0 }} 
                    animate={{ height: 'auto', opacity: 1 }} 
                    className="grid grid-cols-12 gap-2 items-center group overflow-hidden border-b border-high-line pb-2 last:border-none hover:bg-red-50/10 transition-colors"
                  >
                    <div className="col-span-1 text-[10px] font-bold text-[#141414]/30 mono text-center">{index + 1}</div>
                    <div className="col-span-4">
                        <p className="text-xs font-bold text-[#141414] uppercase tracking-tighter truncate">{item.name}</p>
                        {item.originalQty < 99999 && (
                          <span className="text-[9px] font-bold text-slate-400 capitalize">Orig Qty: {item.originalQty}</span>
                        )}
                    </div>
                    <div className="col-span-1 text-[10px] font-black text-[#141414]/40 uppercase text-center">{item.unit}</div>
                    <div className="col-span-1 flex justify-center">
                        <input 
                          ref={index === returnItems.length - 1 ? lastQtyInputRef : null}
                          type="number" 
                          value={item.qty} 
                          onChange={(e) => updateReturnQty(item.id, Number(e.target.value))}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              itemInputRef.current?.focus();
                            }
                          }}
                          className="w-full bg-red-50 rounded-lg p-1 text-center text-xs font-black text-red-700 border border-red-100"
                        />
                    </div>
                    <div className="col-span-1 text-[10px] font-bold text-right mono">{formatCurrency(item.price).replace('$', '')}</div>
                    <div className="col-span-1 text-[10px] font-bold text-high-ink/40 text-center">{item.vatRate}%</div>
                    <div className="col-span-1 text-[10px] font-bold text-right mono text-blue-600">{formatCurrency(item.vatAmount).replace('$', '')}</div>
                    <div className="col-span-2 text-right pr-4 flex items-center justify-end gap-2 text-xs font-black mono tracking-tighter">
                        <span className={item.qty > 0 ? "text-red-600" : "opacity-20"}>
                          {formatCurrency(item.total)}
                        </span>
                        <button onClick={() => removeItem(item.id)} className="p-1 text-red-400 hover:text-red-600 transition-colors opacity-0 group-hover:opacity-100">
                          <Trash2 size={12} />
                        </button>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
              {returnItems.length === 0 && (
                <div className="h-full flex flex-col items-center justify-center space-y-4 opacity-20 py-20 border-2 border-dashed border-red-100 rounded-3xl bg-red-50/10">
                  <RotateCcw size={48} strokeWidth={1.5} className="text-red-300" />
                  <p className="font-mono text-[10px] uppercase font-black tracking-[0.3em] text-red-900">Query Invoice to Process Return</p>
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
                  onClick={() => printReturnInvoice()}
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
                  onClick={exportReturnReport}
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

           <div className="bg-white rounded-2xl border border-[#141414]/5 shadow-sm p-6 space-y-6">
             <h2 className="text-sm font-black uppercase tracking-[0.1em] border-b border-[#141414]/5 pb-4 italic serif-italic">Financial Summary</h2>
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
                   <span className="text-sm font-black text-blue-600 uppercase tracking-tighter italic">Net Refund:</span>
                   <span className="text-2xl font-black text-blue-700 tracking-tighter mono">{formatCurrency(total)}</span>
                </div>

                <div className="p-3 bg-blue-50/50 border border-blue-100 rounded-xl text-[9px] font-bold text-blue-900/60 uppercase leading-relaxed text-center italic">
                   {amountToWords(total)} Only
                </div>
             </div>
           </div>

           {isEditingReturn && (
             <div className="bg-red-50 border-2 border-red-200 p-4 rounded-xl space-y-3">
               <p className="text-[10px] font-black text-red-700 uppercase tracking-widest text-center">Danger Zone</p>
               <button 
                 onClick={() => deleteReturn(originalReturnData)}
                 className="w-full py-3 bg-red-600 text-white rounded-lg text-xs font-black uppercase tracking-widest hover:bg-red-700 transition-all flex items-center justify-center gap-2"
               >
                 <Trash2 size={16} />
                 Void & Delete Return
               </button>
               <p className="text-[8px] font-bold text-red-900/40 text-center uppercase tracking-tighter leading-tight">
                 This will revert stock movements and customer balance adjustments permanently.
               </p>
             </div>
           )}

           <div className="bg-white rounded-2xl border border-high-line overflow-hidden flex flex-col max-h-[300px]">
              <div className="p-4 bg-red-50 border-b border-red-100 flex justify-between items-center shrink-0">
                <h3 className="text-[10px] font-black uppercase tracking-widest text-red-900">Return Ledger</h3>
                <History size={14} className="text-red-900 opacity-30" />
              </div>
              <div className="flex-1 overflow-y-auto">
                {allReturns.map(ret => (
                  <div key={ret.id} className="p-4 border-b border-high-line hover:bg-red-50/30 transition-colors flex justify-between items-center group">
                    <div>
                      <p className="text-xs font-bold text-high-ink">{ret.returnNumber}</p>
                      <p className="text-[9px] opacity-40 uppercase truncate max-w-[120px]">{ret.customerName}</p>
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
