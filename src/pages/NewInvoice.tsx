import React, { useState, useEffect, useRef } from 'react';
import { collection, onSnapshot, addDoc, query, orderBy, writeBatch, doc, getDocs, where, getDoc, limit } from '../lib/firebase';
import { db } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { Plus, Trash2, Save, X, Search, FileText, User, ShoppingBag, Receipt, Calculator, Printer, FileDown, Table, History, ArrowRightLeft, Eye } from 'lucide-react';
import { formatCurrency, cn, handleFirestoreError, OperationType, amountToWords } from '../lib/utils';
import { motion, AnimatePresence } from 'motion/react';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

interface Customer { id: string; name: string; currentBalance: number; }
interface Item { id: string; name: string; nameAr?: string; code: string; salePrice: number; currentStock: number; unit: string; barcode?: string; }
interface InvoiceItem { 
  id: string; 
  name: string; 
  nameAr?: string; 
  qty: number; 
  price: number; 
  total: number; 
  unit: string; 
  vatRate: number;
  vatAmount: number;
  itemCode?: string;
  barcode?: string;
}

export function NewInvoice({ setView }: { setView: (v: string) => void }) {
  const { user } = useAuth();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [invoiceItems, setInvoiceItems] = useState<InvoiceItem[]>([]);
  const [paymentType, setPaymentType] = useState<'cash' | 'credit'>('cash');
  const [discount, setDiscount] = useState(0);
  const [tax, setTax] = useState(0);
  const [useVat, setUseVat] = useState(true);
  const [vatRate, setVatRate] = useState(5);
  const [exportArabic, setExportArabic] = useState(false);
  
  const [itemSearch, setItemSearch] = useState('');
  const [customerSearch, setCustomerSearch] = useState('');
  const [allInvoices, setAllInvoices] = useState<any[]>([]);
  const [invoiceSearchQuery, setInvoiceSearchQuery] = useState('');
  const [showInvoiceResults, setShowInvoiceResults] = useState(false);
  const [isEditingExistingInvoice, setIsEditingExistingInvoice] = useState(false);
  const [editingInvoiceId, setEditingInvoiceId] = useState<string | null>(null);
  const [originalInvoiceData, setOriginalInvoiceData] = useState<any>(null);
  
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
    lastInvoiceNumber: 703276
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
          lastInvoiceNumber: data.lastInvoiceNumber || 703276
        });
        setVatRate(data.vatRate || 5);
      }
    }, (error) => {
      console.error("Error syncing settings:", error);
    });

    const qInvoices = query(collection(db, 'invoices'), orderBy('createdAt', 'desc'), limit(300));
    const unsubscribeInvoices = onSnapshot(qInvoices, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setAllInvoices(data);
    }, (error) => console.error("Invoices sync error:", error));
    
    return () => { unsubscribeC(); unsubscribeI(); unsubscribeS(); unsubscribeInvoices(); };
  }, []);

  const subtotal = invoiceItems.reduce((sum, item) => sum + (item.price * item.qty), 0);
  const totalVat = useVat ? invoiceItems.reduce((sum, item) => sum + item.vatAmount, 0) : 0;
  const total = subtotal + totalVat + tax - discount;

  const filteredCustomers = customers.filter(c => c.name.toLowerCase().includes(customerSearch.toLowerCase()));
  const filteredItems = items.filter(i => {
    const itemData = i as any;
    return itemData.name.toLowerCase().includes(itemSearch.toLowerCase()) || 
           itemData.code.includes(itemSearch) || 
           (itemData.barcode && itemData.barcode.includes(itemSearch));
  });

  const addItem = (item: Item) => {
    const itemData = item as any;
    const rate = itemData.vatRate !== undefined ? itemData.vatRate : 5;
    const existing = invoiceItems.find(i => i.id === item.id);
    
    if (existing) {
      const newQty = existing.qty + 1;
      const rowSubtotal = newQty * existing.price;
      const rowVat = rowSubtotal * (existing.vatRate / 100);
      setInvoiceItems(invoiceItems.map(i => i.id === item.id ? { 
        ...i, 
        qty: newQty, 
        total: rowSubtotal + rowVat,
        vatAmount: rowVat 
      } : i));
    } else {
      const rowSubtotal = item.salePrice;
      const rowVat = rowSubtotal * (rate / 100);
      const newItem: InvoiceItem = { 
        id: item.id, 
        name: item.name, 
        qty: 1, 
        price: item.salePrice, 
        total: rowSubtotal + rowVat, 
        unit: item.unit,
        vatRate: rate,
        vatAmount: rowVat,
        itemCode: item.code,
        barcode: item.barcode
      };
      if (item.nameAr) newItem.nameAr = item.nameAr;
      setInvoiceItems([...invoiceItems, newItem]);
    }
    setItemSearch('');
    setShowItemResults(false);
    setItemResultIndex(0);
    
    // Focus quantity input after a small delay to ensure render
    setTimeout(() => {
      qtyInputRef.current?.focus();
      qtyInputRef.current?.select();
    }, 100);
  };

  const updateQty = (id: string, qty: number) => {
    if (qty <= 0) return removeItem(id);
    setInvoiceItems(invoiceItems.map(i => {
      if (i.id === id) {
        const rowSubtotal = qty * i.price;
        const rowVat = rowSubtotal * (i.vatRate / 100);
        return { ...i, qty, total: rowSubtotal + rowVat, vatAmount: rowVat };
      }
      return i;
    }));
  };

  const removeItem = (id: string) => setInvoiceItems(invoiceItems.filter(i => i.id !== id));

  const handleCustKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      setCustResultIndex(prev => (prev < filteredCustomers.length - 1 ? prev + 1 : prev));
    } else if (e.key === 'ArrowUp') {
      setCustResultIndex(prev => (prev > 0 ? prev - 1 : prev));
    } else if (e.key === 'Enter' && filteredCustomers[custResultIndex]) {
      const c = filteredCustomers[custResultIndex];
      setSelectedCustomer(c);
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

  const handleInvoiceSearch = (val: string) => {
    setInvoiceSearchQuery(val);
    setShowInvoiceResults(val.length > 0);
  };

  const invoiceSearchResults = allInvoices.filter(inv => {
    if (!invoiceSearchQuery) return false;
    const query = invoiceSearchQuery.toLowerCase();
    return (
      inv.invoiceNumber.toLowerCase().includes(query) ||
      inv.customerName.toLowerCase().includes(query)
    );
  }).slice(0, 10);

  const loadInvoiceForEdit = (invoice: any) => {
    const customer = customers.find(c => c.id === invoice.customerId);
    if (customer) {
      setSelectedCustomer(customer);
    } else {
      setSelectedCustomer({ 
        id: invoice.customerId, 
        name: invoice.customerName, 
        currentBalance: 0 
      } as Customer);
    }

    setInvoiceItems(invoice.items);
    setPaymentType(invoice.paymentType);
    setDiscount(invoice.discount);
    setTax(invoice.tax || invoice.adjustment || 0);
    setUseVat(invoice.useVat !== undefined ? invoice.useVat : true);
    setVatRate(invoice.vatRate || settings.vatRate);
    
    setIsEditingExistingInvoice(true);
    setEditingInvoiceId(invoice.id);
    setOriginalInvoiceData(invoice);
    
    setShowInvoiceResults(false);
    setInvoiceSearchQuery('');
    alert(`Loaded Invoice ${invoice.invoiceNumber} for editing.`);
  };

  const exportCurrentToExcel = () => {
    if (invoiceItems.length === 0) return alert('No items to export.');
    
    const timestamp = new Date().toLocaleString();
    const invNo = `INV-${settings.lastInvoiceNumber + 1}`;
    
    // Header Info
    const headerData = [
      ["COMPANY NAME:", settings.companyName],
      ["TAX TIN:", settings.companyTin || '---'],
      ["INVOICE NO:", invNo],
      ["DATE:", timestamp],
      [],
      ["CUSTOMER NAME:", selectedCustomer?.name || "WALK-IN CUSTOMER"],
      ["CUSTOMER ADDR:", (selectedCustomer as any)?.address || '---'],
      ["CUSTOMER TIN:", (selectedCustomer as any)?.tinNumber || '---'],
      [],
      ["#", "ITEM DESCRIPTION", "UNIT", "QUANTITY", "PRICE", "VAT%", "VAT AMOUNT", "TOTAL"]
    ];

    // Item Data
    const itemRows = invoiceItems.map((item, idx) => [
      idx + 1,
      item.name,
      item.unit,
      item.qty,
      item.price,
      item.vatRate,
      item.vatAmount,
      item.total
    ]);

    // Footer Info
    const footerData = [
      [],
      ["", "", "", "", "", "SUBTOTAL:", "", subtotal],
      ["", "", "", "", "", "TOTAL VAT:", "", totalVat],
      ["", "", "", "", "", "DISCOUNT:", "", discount],
      ["", "", "", "", "", "GRAND TOTAL:", "", total],
      [],
      ["AMOUNT IN WORDS:", amountToWords(total).toUpperCase()]
    ];

    const finalData = [...headerData, ...itemRows, ...footerData];
    const ws = XLSX.utils.aoa_to_sheet(finalData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Invoice");
    XLSX.writeFile(wb, `${invNo}_${selectedCustomer?.name || 'CASH'}.xlsx`);
  };

  const exportCurrentToPDF = (action: 'print' | 'export' | 'view' = 'print') => {
    if (invoiceItems.length === 0) return alert('Cannot export empty draft.');
    
    const doc = new jsPDF();
    const isRtl = exportArabic;
    const timestamp = new Date().toLocaleString();
    const invNo = isEditingExistingInvoice ? originalInvoiceData.invoiceNumber : `INV-${settings.lastInvoiceNumber + 1}`;

    const labels = isRtl ? {
      invoice: 'فاتورة مبيعات / SALES INVOICE',
      to: 'إلى / INVOICE TO:',
      date: 'التاريخ / DOCUMENT DATE:',
      payment: 'طريقة الدفع / PAYMENT TYPE:',
      itemsLabel: 'البنود / Line Items:',
      sl: 'م / #',
      item: 'الوصف / DESCRIPTION',
      uom: 'الوحدة / UOM',
      qty: 'الكمية / QTY',
      price: 'السعر / PRICE',
      vat: 'ضريبة / VAT%',
      vatAmt: 'قيمة الضريبة / VAT_AMT',
      total: 'الإجمالي / TOTAL',
      subtotal: 'المجموع الفرعي / Subtotal:',
      vatTotal: `إجمالي الضريبة / VAT Total (${vatRate}%):`,
      discount: 'الخصم / Discount:',
      adjustment: 'التعديل / Adjustment:',
      net: 'الصافي المطلوب / NET PAYABLE:'
    } : {
      invoice: 'SALES INVOICE',
      to: 'INVOICE TO:',
      date: 'DOCUMENT DATE:',
      payment: 'PAYMENT TYPE:',
      itemsLabel: 'Line Items:',
      sl: '#',
      item: 'DESCRIPTION',
      uom: 'UOM',
      qty: 'QTY',
      price: 'UNIT_PRICE',
      vat: 'VAT%',
      vatAmt: 'VAT_AMT',
      total: 'TOTAL',
      subtotal: 'Subtotal:',
      vatTotal: `VAT Total (${vatRate}%):`,
      discount: 'Discount:',
      adjustment: 'Adjustment:',
      net: 'NET PAYABLE:'
    };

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
    doc.text(labels.invoice, 196, 20, { align: 'right' });
    doc.setFontSize(10);
    doc.text(invNo, 196, 28, { align: 'right' });

    // Banner
    doc.setFillColor(241, 245, 249);
    doc.rect(0, 45, 210, 12, 'F');
    doc.setTextColor(71, 85, 105);
    doc.setFontSize(9);
    doc.text(`${labels.date} ${timestamp}`, 14, 52.5);
    doc.text(`${labels.payment} ${paymentType.toUpperCase()}`, 196, 52.5, { align: 'right' });

    // Partner Info
    doc.setTextColor(0, 0, 0);
    doc.setFontSize(10);
    doc.setFont("helvetica", "bold");
    doc.text(labels.to, 14, 70);
    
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
    doc.text(isRtl ? "ملخص / SUMMARY:" : "SUMMARY_STATS:", 140, 70);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text(`${labels.itemsLabel} ${invoiceItems.length}`, 140, 78);
    doc.text(`${isRtl ? "إجمالي الكمية / Total Units:" : "Total Units:"} ${invoiceItems.reduce((s, i) => s + i.qty, 0)}`, 140, 83);
    doc.text(`${isRtl ? "العملة / Currency:" : "Currency:"} OMR`, 140, 88);

    // Item Table
    autoTable(doc, {
      startY: Math.max(leftY, 105),
      head: [[labels.sl, labels.item, labels.uom, labels.qty, labels.price, labels.vat, labels.vatAmt, labels.total]],
      body: invoiceItems.map((item, idx) => [
        idx + 1,
        (isRtl && item.nameAr) ? `${item.nameAr} / ${item.name.toUpperCase()}` : item.name.toUpperCase(),
        (item.unit || 'PCS').toUpperCase(),
        item.qty,
        item.price.toFixed(3),
        `${item.vatRate}%`,
        item.vatAmount.toFixed(3),
        item.total.toFixed(3)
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

    const finalYTotal = (doc as any).lastAutoTable.finalY + 10;

    // Totals
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(120, finalYTotal - 5, 76, 40, 2, 2, 'F');
    
    const displayTotals = [
      { label: labels.subtotal, value: subtotal },
      { label: labels.vatTotal, value: totalVat },
      { label: labels.discount, value: -discount },
      { label: labels.adjustment, value: tax }
    ];

    let ty = finalYTotal;
    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    displayTotals.forEach(row => {
      doc.setTextColor(100, 100, 100);
      doc.text(row.label, 125, ty);
      doc.setTextColor(0, 0, 0);
      doc.text(formatCurrency(row.value).replace('OMR', ''), 190, ty, { align: 'right' });
      ty += 7;
    });

    doc.setDrawColor(30, 80, 220);
    doc.setLineWidth(0.5);
    doc.line(125, ty - 2, 190, ty - 2);
    ty += 5;

    doc.setFontSize(12);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(30, 80, 220);
    doc.text(labels.net, 125, ty);
    doc.text(formatCurrency(total), 190, ty, { align: 'right' });

    // Footer
    const pageCount = (doc as any).internal.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
      doc.setPage(i);
      doc.setFontSize(8);
      doc.setTextColor(150, 150, 150);
      doc.text(`Invoice ${invNo} | Page ${i} of ${pageCount}`, 105, 290, { align: 'center' });
    }

    if (action === 'view') {
      window.open(doc.output('bloburl'), '_blank');
    } else if (action === 'print') {
      doc.autoPrint();
      window.open(doc.output('bloburl'), '_blank');
    } else {
      doc.save(`${invNo}_${selectedCustomer?.name || 'CASH'}.pdf`);
    }
  };

  const handlePrint = () => {
    if (invoiceItems.length === 0) return alert('Cannot print empty draft.');
    window.print();
  };

  const saveInvoice = async () => {
    if (!selectedCustomer) return alert('Select a customer document first.');
    if (invoiceItems.length === 0) return alert('Invoice is empty.');

    try {
      const batch = writeBatch(db);
      const timestamp = new Date().toISOString();
      
      let invoiceRef;
      let invoiceNumber;
      let currentNumber = settings.lastInvoiceNumber;

      if (isEditingExistingInvoice && editingInvoiceId) {
        invoiceRef = doc(db, 'invoices', editingInvoiceId);
        invoiceNumber = originalInvoiceData.invoiceNumber;

        // --- REVERSE ORIGINAL EFFECTS ---
        // 1. Revert Stock
        for (const item of originalInvoiceData.items) {
          const itemRef = doc(db, 'items', item.id);
          const itemDoc = await getDoc(itemRef);
          if (itemDoc.exists()) {
            batch.update(itemRef, { currentStock: (itemDoc.data().currentStock || 0) + item.qty });
          }
        }

        // 2. Revert Customer Balance
        if (originalInvoiceData.paymentType === 'credit') {
          const custRef = doc(db, 'customers', originalInvoiceData.customerId);
          const custDoc = await getDoc(custRef);
          if (custDoc.exists()) {
            batch.update(custRef, { currentBalance: (custDoc.data().currentBalance || 0) - originalInvoiceData.total });
          }
        }
      } else {
        const settingsSnap = await getDoc(doc(db, 'settings', 'global'));
        if (settingsSnap.exists()) {
          currentNumber = settingsSnap.data().lastInvoiceNumber || settings.lastInvoiceNumber;
        }
        
        currentNumber += 1;
        invoiceNumber = `INV-${currentNumber}`;
        invoiceRef = doc(collection(db, 'invoices'));

        const invCheck = await getDocs(query(collection(db, 'invoices'), where('invoiceNumber', '==', invoiceNumber)));
        if (!invCheck.empty) {
          return alert(`Fatal Integrity Error: Invoice ${invoiceNumber} already exists in ledger.`);
        }
      }

      const cleanedItems = invoiceItems.map(item => {
        const cleaned = { ...item };
        if (cleaned.nameAr === undefined) delete cleaned.nameAr;
        return cleaned;
      });

      // 1. Create/Update Invoice
      batch.set(invoiceRef, {
        invoiceNumber,
        date: isEditingExistingInvoice ? originalInvoiceData.date : timestamp,
        customerId: selectedCustomer.id,
        customerName: selectedCustomer.name,
        customerAddress: (selectedCustomer as any).address || '',
        customerPhone: (selectedCustomer as any).phone || '',
        customerTin: (selectedCustomer as any).tinNumber || '',
        companyName: settings.companyName,
        companyAddress: settings.companyAddress,
        companyEmail: settings.companyEmail,
        companyPhone: settings.companyPhone,
        items: cleanedItems,
        subTotal: subtotal,
        vat: totalVat,
        tax,
        discount,
        total,
        paymentType,
        status: paymentType === 'cash' ? 'paid' : 'pending',
        updatedBy: user?.uid || null,
        updatedAt: timestamp,
        ...(isEditingExistingInvoice ? {} : { 
          createdBy: user?.uid || null, 
          createdAt: timestamp 
        }),
        vatAmount: totalVat,
        useVat
      }, { merge: true });

      // 2. Update Settings (only if new invoice)
      if (!isEditingExistingInvoice) {
        const settingsRef = doc(db, 'settings', 'global');
        batch.set(settingsRef, { lastInvoiceNumber: currentNumber }, { merge: true });
        setSettings(prev => ({ ...prev, lastInvoiceNumber: currentNumber }));
      }

      // 3. Apply New Stock
      for (const item of invoiceItems) {
        const itemRef = doc(db, 'items', item.id);
        const itemDoc = await getDoc(itemRef);
        if (itemDoc.exists()) {
          batch.update(itemRef, { currentStock: (itemDoc.data().currentStock || 0) - item.qty });
        }
      }

      // 4. Apply New Customer Balance
      if (paymentType === 'credit') {
        const custRef = doc(db, 'customers', selectedCustomer.id);
        const custDoc = await getDoc(custRef);
        if (custDoc.exists()) {
          batch.update(custRef, { currentBalance: (custDoc.data().currentBalance || 0) + total });
        }
      }

      // 5. Financial Transaction
      const txRef = doc(collection(db, 'transactions'));
      batch.set(txRef, {
        date: timestamp,
        type: paymentType === 'cash' ? 'credit' : 'debit',
        amount: total,
        reference: invoiceNumber,
        description: `${isEditingExistingInvoice ? 'Updated' : 'Sales'} Invoice to ${selectedCustomer.name}`,
        createdAt: timestamp,
        isEdit: isEditingExistingInvoice
      });

      await batch.commit();
      
      alert(isEditingExistingInvoice ? `Invoice ${invoiceNumber} Updated Successfully` : `Invoice ${invoiceNumber} Generated Successfully`);
      resetForm();
    } catch (error) {
      console.error(error);
      alert('Transaction Failed: Ledger could not be updated. Please verify permissions or quota.');
      handleFirestoreError(error, OperationType.WRITE, 'invoices/save');
    }
  };

  const convertToQuotation = async () => {
    if (!selectedCustomer) return alert('Select a customer first.');
    if (invoiceItems.length === 0) return alert('Invoice is empty.');

    try {
      const settingsRef = doc(db, 'settings', 'global');
      const settingsSnap = await getDoc(settingsRef);
      let lastQ = settings.lastQuotationNumber;
      if (settingsSnap.exists()) {
        lastQ = settingsSnap.data().lastQuotationNumber || lastQ;
      }
      
      const qNum = `QTN-${lastQ + 1}`;
      const timestamp = new Date().toISOString();
      
      const quotationData = {
        quotationNumber: qNum,
        date: timestamp,
        customerId: selectedCustomer.id,
        customerName: selectedCustomer.name,
        items: invoiceItems,
        subTotal: subtotal,
        vat: totalVat,
        tax,
        discount,
        total,
        status: 'sent',
        createdAt: timestamp,
        createdBy: user?.uid || null,
        updatedAt: timestamp,
        useVat,
        vatRate
      };

      await addDoc(collection(db, 'quotations'), quotationData);
      await writeBatch(db).update(settingsRef, { lastQuotationNumber: lastQ + 1 }).commit();

      alert(`Draft Converted to Quotation ${qNum} successfully.`);
      setView('quotations');
    } catch (error) {
       handleFirestoreError(error, OperationType.WRITE, 'quotations/convert');
    }
  };

  const resetForm = () => {
    setSelectedCustomer(null);
    setInvoiceItems([]);
    setDiscount(0);
    setTax(0);
    setUseVat(true);
    setPaymentType('cash');
    setIsEditingExistingInvoice(false);
    setEditingInvoiceId(null);
    setOriginalInvoiceData(null);
  };

  return (
    <div className="h-full flex flex-col gap-6">
      <div className="flex justify-between items-center">
        <div className="flex-1">
          <h1 className="text-[21px] font-bold text-[#141414] tracking-tighter uppercase italic">{settings.companyName}</h1>
          <p className="text-[11px] font-medium text-[#141414]/50 italic uppercase tracking-widest">{isEditingExistingInvoice ? `EDITING INVOICE: ${originalInvoiceData?.invoiceNumber}` : 'NODE TRANSACTION PORTAL'}</p>
        </div>
        
        {/* Invoice Search Bar */}
        <div className="flex-1 max-w-md mx-8 relative">
          <div className="relative group">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-blue-600 opacity-40 group-focus-within:opacity-100 transition-opacity" size={18} />
            <input 
              type="text" 
              placeholder="SEARCH INVOICE / CUSTOMER TO EDIT..."
              value={invoiceSearchQuery}
              onChange={(e) => handleInvoiceSearch(e.target.value)}
              className="w-full pl-10 pr-4 py-3 bg-blue-50 border-2 border-blue-200 rounded-2xl text-[11px] font-black uppercase tracking-widest focus:outline-none focus:border-blue-500 focus:bg-white transition-all placeholder:text-blue-900/20"
            />
            {showInvoiceResults && invoiceSearchQuery && (
              <div className="absolute top-full left-0 right-0 mt-2 bg-white border-2 border-blue-500 rounded-2xl shadow-2xl z-[100] max-h-80 overflow-y-auto">
                {invoiceSearchResults.length > 0 ? (
                  invoiceSearchResults.map((inv) => (
                    <button 
                      key={inv.id} 
                      onClick={() => loadInvoiceForEdit(inv)}
                      className="w-full text-left p-4 border-b border-blue-50 last:border-none hover:bg-blue-50 transition-colors flex justify-between items-center group"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-black text-blue-600">{inv.invoiceNumber}</span>
                          <span className="text-[10px] font-bold opacity-30">|</span>
                          <span className="text-[10px] font-bold opacity-40">{new Date(inv.date).toLocaleDateString()}</span>
                        </div>
                        <p className="text-sm font-bold uppercase tracking-tighter mt-1">{inv.customerName}</p>
                      </div>
                      <div className="text-right flex flex-col items-end">
                        <span className="text-xs font-black text-slate-800">{formatCurrency(inv.total)}</span>
                        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <span className="text-[9px] font-black text-blue-600 uppercase italic">Click to Edit</span>
                          <History size={10} className="text-blue-600" />
                        </div>
                      </div>
                    </button>
                  ))
                ) : (
                  <div className="p-8 text-center text-[10px] font-bold opacity-30 uppercase tracking-widest italic font-black">
                    No results found in ledger
                  </div>
                )}
              </div>
            )}
          </div>
          {showInvoiceResults && invoiceSearchQuery && (
            <div className="fixed inset-0 z-[90]" onClick={() => setShowInvoiceResults(false)} />
          )}
        </div>

        <div className="flex gap-3">
          <button onClick={resetForm} className="px-4 py-2 border border-[#141414]/10 rounded-xl text-xs font-bold hover:bg-white transition-colors cursor-pointer uppercase">Abort session</button>
          <button onClick={saveInvoice} className="flex items-center gap-2 bg-[#141414] text-white px-6 py-2 rounded-xl text-xs font-bold hover:invert transition-all shadow-lg cursor-pointer">
            <Save size={16} />
            {isEditingExistingInvoice ? 'UPDATE & SAVE' : 'FINALIZE & PRINT'}
          </button>
        </div>
      </div>

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-3 gap-8 min-h-0">
        <div className="lg:col-span-2 flex flex-col gap-6 min-h-0">
          <div className="bg-white rounded-2xl border border-[#141414]/5 shadow-sm p-6 flex flex-col gap-6">
            <div className="flex gap-6">
              <div className="flex-1 relative">
                <label className="text-[10px] font-bold text-[#141414]/40 uppercase mb-2 block tracking-widest">Target Partner / Customer</label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 text-[#141414]/30" size={18} />
                  <input 
                    type="text" 
                    placeholder={selectedCustomer ? selectedCustomer.name : "Search registered customers..."}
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
                      {filteredCustomers.map((c, idx) => (
                        <button 
                          key={c.id} 
                          onClick={() => { setSelectedCustomer(c); setShowCustResults(false); setCustomerSearch(''); itemSearchRef.current?.focus(); }} 
                          className={cn(
                            "w-full text-left px-4 py-3 border-b border-[#141414]/5 last:border-none flex items-center justify-between group",
                            idx === custResultIndex ? "bg-high-ink text-high-bg" : "hover:bg-[#141414]/5"
                          )}
                        >
                          <div>
                            <p className="text-sm font-bold">{c.name}</p>
                            <p className={cn("text-[10px] font-mono", idx === custResultIndex ? "opacity-60" : "text-[#141414]/40")}>BAL: {formatCurrency(c.currentBalance)}</p>
                          </div>
                          <Plus size={14} className={cn("opacity-0 group-hover:opacity-100", idx === custResultIndex && "opacity-100")} />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div className="w-48">
                <label className="text-[10px] font-bold text-[#141414]/40 uppercase mb-2 block tracking-widest text-right">Settlement Path</label>
                <div className="flex bg-[#141414]/5 p-1 rounded-xl">
                  <button onClick={() => setPaymentType('cash')} className={cn("flex-1 py-2 text-[10px] font-bold rounded-lg transition-all", paymentType === 'cash' ? "bg-white text-[#141414] shadow-sm" : "text-[#141414]/40")}>CASH</button>
                  <button onClick={() => setPaymentType('credit')} className={cn("flex-1 py-2 text-[10px] font-bold rounded-lg transition-all", paymentType === 'credit' ? "bg-white text-red-600 shadow-sm" : "text-[#141414]/40")}>CREDIT</button>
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
            <div className="flex-1 overflow-y-auto custom-scrollbar p-6 space-y-3">
              <AnimatePresence initial={false}>
                {invoiceItems.map((item, index) => (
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
                          ref={index === invoiceItems.length - 1 ? qtyInputRef : null}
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
              {invoiceItems.length === 0 && (
                <div className="h-full flex flex-col items-center justify-center space-y-4 opacity-20 py-20 border-2 border-dashed border-[#141414]/10 rounded-3xl">
                  <Calculator size={48} strokeWidth={1.5} />
                  <p className="font-mono text-xs uppercase font-bold tracking-widest">Terminal Idle - Add assets to begin</p>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="lg:col-span-1 space-y-6">
          {/* Action Hub - Prominent Buttons at Top */}
          <div className="bg-[#141414] p-6 rounded-2xl shadow-xl space-y-4">
            <h3 className="text-xs font-black text-white uppercase tracking-[0.2em] flex items-center gap-2 border-b border-white/5 pb-4">
              <History size={16} className="text-blue-400" />
              Document Actions
            </h3>
            
            <div className="grid grid-cols-1 gap-2">
              <button 
                onClick={saveInvoice}
                className="w-full py-4 rounded-xl bg-blue-600 text-white text-[11px] font-black hover:bg-blue-700 transition-all uppercase tracking-[0.15em] flex items-center justify-center gap-3 cursor-pointer shadow-[0_10px_20px_-5px_rgba(37,99,235,0.4)] active:scale-[0.98]"
              >
                <Save size={18} />
                {isEditingExistingInvoice ? 'UPDATE & SAVE INVOICE' : 'FINALIZE & SAVE INVOICE'}
              </button>
            </div>

            <div className="grid grid-cols-4 gap-2">
              <button 
                onClick={() => exportCurrentToPDF('view')}
                className="flex flex-col items-center justify-center gap-2 p-3 rounded-xl bg-white/5 border border-white/10 text-white hover:bg-white/10 transition-all group"
                title="View PDF"
              >
                <Eye size={18} className="text-purple-400 group-hover:scale-110 transition-transform" />
                <span className="text-[8px] font-black uppercase tracking-widest opacity-60">View</span>
              </button>
              <button 
                onClick={() => exportCurrentToPDF('print')}
                className="flex flex-col items-center justify-center gap-2 p-3 rounded-xl bg-white/5 border border-white/10 text-white hover:bg-white/10 transition-all group"
                title="Print PDF"
              >
                <Printer size={18} className="text-blue-400 group-hover:scale-110 transition-transform" />
                <span className="text-[8px] font-black uppercase tracking-widest opacity-60">Print</span>
              </button>
              <button 
                onClick={() => exportCurrentToPDF('export')}
                className="flex flex-col items-center justify-center gap-2 p-3 rounded-xl bg-white/5 border border-white/10 text-white hover:bg-white/10 transition-all group"
                title="Download PDF"
              >
                <FileText size={18} className="text-red-400 group-hover:scale-110 transition-transform" />
                <span className="text-[8px] font-black uppercase tracking-widest opacity-60">PDF</span>
              </button>
              <button 
                onClick={exportCurrentToExcel}
                className="flex flex-col items-center justify-center gap-2 p-3 rounded-xl bg-white/5 border border-white/10 text-white hover:bg-white/10 transition-all group"
                title="Export Excel"
              >
                <Table size={18} className="text-green-400 group-hover:scale-110 transition-transform" />
                <span className="text-[8px] font-black uppercase tracking-widest opacity-60">Excel</span>
              </button>
            </div>
            
            <button 
              onClick={convertToQuotation}
              className="w-full py-3 rounded-xl bg-amber-500 text-white text-[10px] font-black border border-amber-400/20 hover:bg-amber-600 transition-all uppercase tracking-widest flex items-center justify-center gap-2 cursor-pointer shadow-lg"
            >
              <ArrowRightLeft size={16} />
              Convert to Quotation
            </button>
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

                <div className="p-3 bg-high-bg border border-high-line rounded-xl flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <input 
                      type="checkbox" 
                      id="arabic-toggle"
                      checked={exportArabic}
                      onChange={(e) => setExportArabic(e.target.checked)}
                      className="w-4 h-4 rounded border-gray-300 text-high-ink focus:ring-high-ink"
                    />
                    <label htmlFor="arabic-toggle" className="text-[10px] font-bold uppercase tracking-wider cursor-pointer">Export In Arabic (تصدير بالعربية)</label>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-[8px] font-black uppercase text-blue-600 px-1 bg-blue-50 rounded">RTL Mode</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-[10px] font-bold text-[#141414]/40 uppercase block mb-1">Discount</label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-[#141414]/30">$</span>
                      <input type="number" value={discount} onChange={(e) => setDiscount(Number(e.target.value))} className="w-full bg-[#141414]/2 border border-[#141414]/10 rounded-xl px-7 py-3 text-sm font-bold text-red-700 focus:outline-none focus:ring-2 focus:ring-red-500/10" />
                    </div>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-[#141414]/40 uppercase block mb-1">Adjustment</label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-[#141414]/30">$</span>
                      <input type="number" value={tax} onChange={(e) => setTax(Number(e.target.value))} className="w-full bg-[#141414]/2 border border-[#141414]/10 rounded-xl px-7 py-3 text-sm font-bold text-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500/10" />
                    </div>
                  </div>
                </div>
                <div className="pt-4 border-t border-dashed border-[#141414]/10">
                  <div className="flex flex-col items-end">
                    <p className="text-[10px] font-bold text-[#141414]/40 uppercase tracking-widest mb-1">Amount Due</p>
                    <p className="text-4xl font-bold text-[#141414] tracking-tighter mono">{formatCurrency(total)}</p>
                    <div className="mt-2 flex items-center gap-2">
                       <div className={cn("w-2 h-2 rounded-full", paymentType === 'cash' ? "bg-green-500" : "bg-red-500")} />
                       <span className="text-[10px] font-bold uppercase tracking-widest">{paymentType} TRANS.</span>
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
              <div className="flex justify-between"><span>SERIAL:</span> <span className="font-bold text-blue-600">INV-{settings.lastInvoiceNumber + 1}</span></div>
              <div className="flex justify-between"><span>STATUS:</span> <span className="font-bold uppercase italic">DRAFT_MODE</span></div>
              <div className="flex justify-between"><span>ITEMS:</span> <span className="font-bold text-blue-600">{invoiceItems.length}</span></div>
              <div className="flex justify-between"><span>UNITS:</span> <span className="font-bold text-blue-600">{invoiceItems.reduce((s,i) => s+i.qty, 0)}</span></div>
              <div className="pt-2 border-t border-[#141414]/5 flex justify-between uppercase"><span>VAT:</span> <span className="font-bold">{formatCurrency(totalVat)}</span></div>
            </div>
          </div>
        </div>
      </div>
      <div id="invoice-preview-root" className="hidden print:block fixed inset-0 bg-white p-0">
        <div className="max-w-[800px] mx-auto p-12">
          {/* Header */}
          <div className="relative h-40 bg-white overflow-hidden flex shadow-lg">
            <div className="w-[70%] bg-blue-600 p-8 flex flex-col justify-center text-white relative">
              <div className="absolute top-0 right-0 w-20 h-full bg-blue-700 -skew-x-12 translate-x-10" />
              <h3 className="text-4xl font-black tracking-tighter uppercase italic drop-shadow-md">{settings.companyName}</h3>
              <p className="text-[10px] font-bold opacity-80 mt-1 uppercase tracking-widest">{settings.companyAddress}</p>
              <div className="mt-4 flex gap-4 text-[10px] font-bold opacity-90 border-t border-white/20 pt-2">
                <p>{settings.companyEmail}</p>
                <p>{settings.companyPhone}</p>
              </div>
            </div>
            <div className="flex-1 bg-slate-100 flex items-center justify-center relative">
              <h2 className="text-xl font-black text-slate-200 absolute -right-4 -bottom-4 select-none uppercase tracking-tighter">Invoice</h2>
              <div className="text-center relative z-10">
                <span className="text-[10px] font-black tracking-[0.3em] text-blue-600 block mb-1">OFFICIAL</span>
                <h4 className="text-lg font-black text-slate-800 tracking-tighter uppercase italic text-2xl">Invoice</h4>
              </div>
            </div>
          </div>

          <div className="flex h-12 border-b-2 border-high-ink">
            <div className="w-[50%] bg-blue-600 flex items-center px-8 border-r border-white/10 text-white text-xs font-bold uppercase tracking-widest">
              Invoice No: <span className="ml-2 font-black">INV-{settings.lastInvoiceNumber + 1}</span>
            </div>
            <div className="flex-1 bg-slate-100 flex items-center px-8 text-slate-500 text-xs font-bold uppercase tracking-widest">
              Date: <span className="ml-2 font-black text-slate-900">{new Date().toLocaleDateString()}</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-0 border-x-2 border-high-ink/5">
            <div className="p-8 border-r border-high-ink/5 bg-blue-50/30">
              <p className="text-[10px] font-black text-blue-600 uppercase tracking-widest mb-6 border-b border-blue-100 pb-2">Invoice To:</p>
              <h5 className="text-2xl font-black uppercase text-high-ink mb-4">{selectedCustomer?.name || 'Walk-in Customer'}</h5>
              <p className="text-xs font-bold uppercase text-high-ink/80 leading-relaxed">{(selectedCustomer as any)?.address || '---'}</p>
              <p className="text-xs font-bold uppercase text-high-ink/80 mt-2">VAT: {(selectedCustomer as any)?.tinNumber || '---'}</p>
            </div>
            <div className="p-8 bg-slate-50/50">
              <p className="text-[10px] font-black text-blue-600 uppercase tracking-widest mb-6 border-b border-blue-100 pb-2">Account Meta:</p>
              <div className="space-y-4">
                <div className="flex justify-between items-center">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">Payment Method</span>
                  <span className="text-xs font-black uppercase">{paymentType} Settlement</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">Digital Status</span>
                  <span className="text-xs font-black uppercase text-blue-600">PENDING</span>
                </div>
              </div>
            </div>
          </div>

          <table className="w-full mt-12 border-collapse">
            <thead>
              <tr className="bg-blue-600 text-white">
                <th className="py-2 px-4 text-[10px] font-black uppercase text-left">#</th>
                <th className="py-2 px-4 text-[10px] font-black uppercase text-left">Description</th>
                <th className="py-2 px-4 text-[10px] font-black uppercase text-center">Unit</th>
                <th className="py-2 px-4 text-[10px] font-black uppercase text-center">Qty</th>
                <th className="py-2 px-4 text-[10px] font-black uppercase text-right">Price</th>
                <th className="py-2 px-4 text-[10px] font-black uppercase text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {invoiceItems.map((item, idx) => (
                <tr key={idx}>
                  <td className="py-2 px-4 text-[10px] font-bold opacity-30">{idx + 1}</td>
                  <td className="py-2 px-4 text-xs font-black uppercase">{item.name}</td>
                  <td className="py-2 px-4 text-[10px] font-bold text-center">{item.unit}</td>
                  <td className="py-2 px-4 text-xs font-black text-center">{item.qty}</td>
                  <td className="py-2 px-4 text-xs font-bold text-right">{formatCurrency(item.price)}</td>
                  <td className="py-2 px-4 text-xs font-black text-right">{formatCurrency(item.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="grid grid-cols-2 gap-12 pt-12 items-end">
            <div className="space-y-12">
              <div>
                <p className="text-[9px] font-black text-blue-600 uppercase tracking-[0.2em] mb-2">Amount in Words:</p>
                <p className="text-xs font-bold text-high-ink/60 italic lowercase bg-blue-50/50 p-3 rounded-lg border border-blue-100/50">
                  {amountToWords(total)}
                </p>
              </div>
              <div className="flex gap-24 pt-32 pb-12">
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
            <div className="bg-slate-100 p-8 rounded-3xl text-slate-900 border-2 border-slate-200">
              <div className="space-y-4">
                <div className="flex justify-between text-[10px] font-bold text-slate-500 uppercase">
                  <span>Subtotal</span>
                  <span className="font-black">{formatCurrency(subtotal)}</span>
                </div>
                <div className="flex justify-between text-[10px] font-bold text-blue-600 uppercase">
                  <span>Tax (VAT)</span>
                  <span className="font-black">{formatCurrency(totalVat)}</span>
                </div>
                <div className="border-t border-slate-200 pt-4 mt-2 flex justify-between items-center">
                  <span className="text-sm font-black uppercase tracking-[0.2em]">Grand Total</span>
                  <span className="text-4xl font-black text-blue-600">{formatCurrency(total)}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <style>{`
        @media print {
          @page { margin: 0; size: auto; }
          body { margin: 0; padding: 0; background: white !important; }
          
          /* Hide all content by default */
          body * {
            visibility: hidden !important;
          }
          
          /* Show only the targeted invoice and its descendants */
          #invoice-preview-root, #invoice-preview-root * {
            visibility: visible !important;
          }
          
          /* Ensure the target is positioned at the very top left */
          #invoice-preview-root {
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
        }
      `}</style>
    </div>
  );
}
