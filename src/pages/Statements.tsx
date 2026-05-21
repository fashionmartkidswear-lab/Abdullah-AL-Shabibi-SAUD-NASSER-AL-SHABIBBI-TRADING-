import React, { useState, useEffect } from 'react';
import { collection, query, where, getDocs, orderBy, onSnapshot } from '../lib/firebase';
import { db } from '../lib/firebase';
import { 
  FileText, 
  Printer, 
  FileSpreadsheet, 
  Search, 
  Calendar, 
  Users, 
  Truck,
  ArrowRight,
  ChevronRight,
  Filter,
  Eye,
  Download
} from 'lucide-react';
import { formatCurrency, formatDate, cn, amountToWords, handleFirestoreError, OperationType } from '../lib/utils';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { motion, AnimatePresence } from 'motion/react';

interface LedgerEntry {
  id: string;
  date: string;
  type: string;
  reference: string;
  description: string;
  debit: number;
  credit: number;
  balance: number;
  rawDate: string;
}

interface Entity {
  id: string;
  name: string;
  currentBalance?: number;
}

export function Statements() {
  const [entityType, setEntityType] = useState<'customer' | 'supplier'>('customer');
  const [entities, setEntities] = useState<Entity[]>([]);
  const [selectedEntityId, setSelectedEntityId] = useState('');
  const [startDate, setStartDate] = useState(new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0]);
  const [endDate, setEndDate] = useState(new Date().toISOString().split('T')[0]);
  const [entries, setEntries] = useState<LedgerEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [openingBalance, setOpeningBalance] = useState(0);

  // Fetch entities based on type
  useEffect(() => {
    const colName = entityType === 'customer' ? 'customers' : 'suppliers';
    const unsub = onSnapshot(collection(db, colName), (snap) => {
      setEntities(snap.docs.map(d => ({ id: d.id, ...d.data() } as Entity)));
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, colName);
    });
    return () => unsub();
  }, [entityType]);

  const generateStatement = async () => {
    if (!selectedEntityId) return;
    setLoading(true);
    try {
      const allEntries: LedgerEntry[] = [];
      
      const fetchCollection = async (col: string, q: any) => {
        try {
          return await getDocs(q);
        } catch (error) {
          handleFirestoreError(error, OperationType.GET, col);
          return { docs: [] };
        }
      };
      
      const transactionQueries = [];
      
      if (entityType === 'customer') {
        transactionQueries.push(fetchCollection('invoices', query(collection(db, 'invoices'), where('customerId', '==', selectedEntityId))));
        transactionQueries.push(fetchCollection('receipt_vouchers', query(collection(db, 'receipt_vouchers'), where('customerId', '==', selectedEntityId))));
        transactionQueries.push(fetchCollection('returns', query(collection(db, 'returns'), where('customerId', '==', selectedEntityId))));
        transactionQueries.push(fetchCollection('credit_notes', query(collection(db, 'credit_notes'), where('entityId', '==', selectedEntityId))));
      } else {
        transactionQueries.push(fetchCollection('purchases', query(collection(db, 'purchases'), where('supplierId', '==', selectedEntityId))));
        transactionQueries.push(fetchCollection('payment_vouchers', query(collection(db, 'payment_vouchers'), where('supplierId', '==', selectedEntityId))));
        transactionQueries.push(fetchCollection('purchase_returns', query(collection(db, 'purchase_returns'), where('supplierId', '==', selectedEntityId))));
        transactionQueries.push(fetchCollection('debit_notes', query(collection(db, 'debit_notes'), where('entityId', '==', selectedEntityId))));
      }

      const results = await Promise.all(transactionQueries);
      
      results.forEach(snap => {
        snap.docs.forEach(doc => {
          const data = doc.data();
          const date = data.date;
          let debit = 0;
          let credit = 0;
          let type = '';
          let ref = '';

          // Normalize fields based on collection structure
          if (data.invoiceNumber) { // Sales Invoice
            type = 'Sales Invoice';
            ref = data.invoiceNumber;
            debit = data.total || 0;
          } else if (data.voucherNo && data.voucherNo.startsWith('RV')) { // Receipt
            type = 'Receipt Voucher';
            ref = data.voucherNo;
            credit = data.amount || 0;
          } else if (data.returnNumber) { // Sales Return
            type = 'Sales Return';
            ref = data.returnNumber;
            credit = data.total || 0;
          } else if (data.purchaseNumber) { // Purchase
            type = 'Purchase Invoice';
            ref = data.purchaseNumber;
            credit = data.total || 0;
          } else if (data.voucherNo && data.voucherNo.startsWith('PV')) { // Payment
            type = 'Payment Voucher';
            ref = data.voucherNo;
            debit = data.amount || 0;
          } else if (data.purchaseReturnNumber) { // Purchase Return
            type = 'Purchase Return';
            ref = data.purchaseReturnNumber;
            debit = data.total || 0;
          } else if (data.noteNumber) { // Financial Note
            const isDebit = data.noteNumber.startsWith('DBN') || data.type === 'debit';
            type = isDebit ? 'Debit Note' : 'Credit Note';
            ref = data.noteNumber;
            if (entityType === 'customer') {
              if (isDebit) debit = data.amount || 0;
              else credit = data.amount || 0;
            } else {
              if (isDebit) credit = data.amount || 0;
              else debit = data.amount || 0;
            }
          }

          allEntries.push({
            id: doc.id,
            date,
            type,
            reference: ref,
            description: data.narration || '',
            debit,
            credit,
            balance: 0,
            rawDate: date
          });
        });
      });

      // Sort by date
      allEntries.sort((a, b) => new Date(a.rawDate).getTime() - new Date(b.rawDate).getTime());

      // Separate into Opening and Period
      let runningBalance = 0;
      const periodEntries: LedgerEntry[] = [];
      let opBal = 0;

      allEntries.forEach(entry => {
        if (!entry.rawDate) return;
        const entryDateStr = entry.rawDate.split('T')[0];

        if (entryDateStr < startDate) {
          opBal += (entry.debit - entry.credit);
        } else if (entryDateStr >= startDate && entryDateStr <= endDate) {
          periodEntries.push(entry);
        }
      });

      setOpeningBalance(opBal);
      runningBalance = opBal;

      const finalEntries = periodEntries.map(entry => {
        runningBalance += (entry.debit - entry.credit);
        return { ...entry, balance: runningBalance };
      });

      setEntries(finalEntries);
    } catch (error) {
      console.error("Statement Error:", error);
    } finally {
      setLoading(false);
    }
  };

  const exportExcel = () => {
    const entity = entities.find(e => e.id === selectedEntityId);
    const wsData = [
      [`${entityType.toUpperCase()} STATEMENT OF ACCOUNT`],
      [`Entity: ${entity?.name}`],
      [`Period: ${startDate} to ${endDate}`],
      [],
      ['Date', 'Type', 'Reference', 'Description', 'Debit (DR)', 'Credit (CR)', 'Balance']
    ];

    wsData.push([startDate, 'OPENING BALANCE', '', '', openingBalance > 0 ? openingBalance : 0, openingBalance < 0 ? Math.abs(openingBalance) : 0, openingBalance]);

    entries.forEach(e => {
      wsData.push([e.date, e.type, e.reference, e.description, e.debit || '', e.credit || '', e.balance]);
    });

    const ws = XLSX.utils.aoa_to_sheet(wsData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Statement");
    XLSX.writeFile(wb, `${entity?.name}_Statement.xlsx`);
  };

  const exportPDF = () => {
    const entity = entities.find(e => e.id === selectedEntityId);
    const doc = new jsPDF();
    
    // Header
    doc.setFontSize(24);
    doc.setTextColor(0, 0, 0);
    doc.text("STATEMENT OF ACCOUNT", 105, 20, { align: 'center' });
    
    doc.setFontSize(11);
    doc.setTextColor(40, 40, 40);
    doc.text(`Entity: ${entity?.name}`, 14, 35);
    doc.text(`Period: ${startDate} to ${endDate}`, 14, 42);
    doc.text(`Report date: ${new Date().toLocaleString()}`, 14, 49);

    const formatPDFValue = (val: number, isDebitCredit = true) => {
      if (isDebitCredit && Math.abs(val) < 0.001) return '';
      return val.toFixed(3);
    };

    const body = [
      [
        startDate, 
        'OPENING BALANCE', 
        '', 
        '', 
        formatPDFValue(openingBalance > 0 ? openingBalance : 0), 
        formatPDFValue(openingBalance < 0 ? Math.abs(openingBalance) : 0), 
        formatPDFValue(openingBalance, false)
      ]
    ];

    entries.forEach(e => {
      body.push([
        e.date, 
        e.type, 
        e.reference, 
        e.description, 
        formatPDFValue(e.debit), 
        formatPDFValue(e.credit), 
        formatPDFValue(e.balance, false)
      ]);
    });

    const totalDebit = entries.reduce((sum, e) => sum + e.debit, 0);
    const totalCredit = entries.reduce((sum, e) => sum + e.credit, 0);
    const finalBalance = entries.length > 0 ? entries[entries.length - 1].balance : openingBalance;

    autoTable(doc, {
      startY: 60,
      head: [['Date', 'Type', 'Reference', 'Description', 'Debit', 'Credit', 'Balance']],
      body: body,
      theme: 'grid',
      headStyles: { 
        fillColor: [26, 188, 156], 
        textColor: [255, 255, 255], 
        fontStyle: 'bold',
        fontSize: 9,
        halign: 'left'
      },
      styles: { 
        fontSize: 8, 
        cellPadding: 3,
        valign: 'middle'
      },
      columnStyles: {
        4: { halign: 'right' },
        5: { halign: 'right' },
        6: { halign: 'right' }
      },
      margin: { top: 60 }
    });

    const tableMetadata = (doc as any).lastAutoTable;
    const finalTableY = tableMetadata.finalY;
    const cols = tableMetadata.columns;
    const rowH = 10;

    // Calculate total width of first 4 columns for "Total-" label
    const labelWidth = cols[0].width + cols[1].width + cols[2].width + cols[3].width;
    const startX = 14;

    // 1. Draw "TOTAL (OMR)" Teal Box
    doc.setFillColor(26, 188, 156);
    doc.rect(startX, finalTableY, labelWidth, rowH, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text("TOTAL (OMR)", startX + labelWidth - 5, finalTableY + 6.5, { align: 'right' });

    // 2. Draw Debit Total Cell
    doc.setDrawColor(40, 40, 40);
    doc.rect(startX + labelWidth, finalTableY, cols[4].width, rowH);
    doc.setTextColor(19, 93, 102);
    doc.setFontSize(10);
    doc.text(totalDebit.toFixed(3), startX + labelWidth + cols[4].width - 3, finalTableY + 6.5, { align: 'right' });

    // 3. Draw Credit Total Cell
    doc.rect(startX + labelWidth + cols[4].width, finalTableY, cols[5].width, rowH);
    doc.text(totalCredit.toFixed(3), startX + labelWidth + cols[4].width + cols[5].width - 3, finalTableY + 6.5, { align: 'right' });

    // 4. Draw Final Balance Total Cell (Bold)
    doc.rect(startX + labelWidth + cols[4].width + cols[5].width, finalTableY, cols[6].width, rowH);
    doc.setTextColor(0, 0, 0);
    doc.setFontSize(11);
    doc.setFont("helvetica", "bold");
    doc.text(finalBalance.toFixed(3), startX + labelWidth + cols[4].width + cols[5].width + cols[6].width - 3, finalTableY + 6.5, { align: 'right' });

    doc.save(`${entity?.name}_Statement.pdf`);
  };

  const entity = entities.find(e => e.id === selectedEntityId);

  return (
    <div className="h-full flex flex-col p-8 bg-slate-50 overflow-hidden font-sans">
      <div className="flex justify-between items-center mb-8 shrink-0">
        <div>
          <h1 className="text-[28px] font-black tracking-tighter uppercase italic serif-italic text-slate-900 leading-none">System Statements</h1>
          <p className="text-[10px] font-black opacity-30 uppercase tracking-[0.2em] mt-2">Audit Ledger Management & Reconciliation Protocols</p>
        </div>
        
        <div className="flex gap-3">
          <button 
            disabled={!selectedEntityId || entries.length === 0}
            onClick={exportExcel}
            className="group px-4 py-3 bg-white border-2 border-slate-200 hover:border-green-600 hover:text-green-600 transition-all cursor-pointer shadow-sm flex items-center gap-2 text-[10px] uppercase font-black disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <FileSpreadsheet size={16} className="group-hover:scale-110 transition-transform" />
            Export Excel
          </button>
          <button 
            disabled={!selectedEntityId || entries.length === 0}
            onClick={exportPDF}
            className="group px-4 py-3 bg-white border-2 border-slate-200 hover:border-red-600 hover:text-red-600 transition-all cursor-pointer shadow-sm flex items-center gap-2 text-[10px] uppercase font-black disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <Printer size={16} className="group-hover:scale-110 transition-transform" />
            Print Report
          </button>
        </div>
      </div>

      <div className="grid grid-cols-12 gap-6 mb-8 shrink-0">
        <div className="col-span-12 xl:col-span-9 bg-white border-2 border-slate-200 p-6 flex flex-col gap-6 shadow-sm rounded-sm">
          <div className="grid grid-cols-2 gap-4">
            <button 
              onClick={() => { setEntityType('customer'); setSelectedEntityId(''); setEntries([]); }}
              className={cn(
                "py-4 text-[12px] font-black uppercase tracking-widest border-2 transition-all flex items-center justify-center gap-3",
                entityType === 'customer' 
                  ? "bg-slate-900 text-white border-slate-900 shadow-md" 
                  : "bg-white text-slate-400 border-slate-100 hover:border-slate-300 hover:text-slate-600"
              )}
            >
              <Users size={18} />
              Customer Accounts
            </button>
            <button 
              onClick={() => { setEntityType('supplier'); setSelectedEntityId(''); setEntries([]); }}
              className={cn(
                "py-4 text-[12px] font-black uppercase tracking-widest border-2 transition-all flex items-center justify-center gap-3",
                entityType === 'supplier' 
                  ? "bg-slate-900 text-white border-slate-900 shadow-md" 
                  : "bg-white text-slate-400 border-slate-100 hover:border-slate-300 hover:text-slate-600"
              )}
            >
               <Truck size={18} />
               Supplier Records
            </button>
          </div>

          <div className="grid grid-cols-12 gap-4 items-end">
            <div className="col-span-12 md:col-span-5 space-y-2">
               <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-2">
                 <Search size={12} />
                 Resolve {entityType === 'customer' ? 'Debtor' : 'Creditor'} Instance
               </label>
               <select 
                value={selectedEntityId} 
                onChange={(e) => setSelectedEntityId(e.target.value)}
                className="w-full p-4 bg-slate-50 border-2 border-slate-100 text-sm font-black uppercase focus:border-slate-900 focus:bg-white outline-none transition-all rounded-sm"
               >
                 <option value="">-- SEARCH MASTER DIRECTORY --</option>
                 {entities.map(e => (
                   <option key={e.id} value={e.id}>{e.name}</option>
                 ))}
               </select>
            </div>

            <div className="col-span-6 md:col-span-2 space-y-2">
              <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-2">
                <Calendar size={12} />
                From
              </label>
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-full p-3.5 bg-slate-50 border-2 border-slate-100 text-xs font-black outline-none focus:border-slate-900 transition-all rounded-sm" />
            </div>

            <div className="col-span-6 md:col-span-2 space-y-2">
              <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-2">
                <Calendar size={12} />
                To
              </label>
              <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="w-full p-3.5 bg-slate-50 border-2 border-slate-100 text-xs font-black outline-none focus:border-slate-900 transition-all rounded-sm" />
            </div>

            <div className="col-span-12 md:col-span-3">
              <button 
                onClick={generateStatement}
                disabled={!selectedEntityId || loading}
                className={cn(
                  "w-full py-4 text-[11px] font-black uppercase tracking-[0.2em] transition-all flex items-center justify-center gap-2 rounded-sm shadow-lg",
                  !selectedEntityId || loading 
                    ? "bg-slate-100 text-slate-300 cursor-not-allowed" 
                    : "bg-slate-900 text-white hover:bg-slate-800 active:scale-95"
                )}
              >
                {loading ? 'Processing...' : 'Fetch Ledger Data'}
                {!loading && <ArrowRight size={16} />}
              </button>
            </div>
          </div>
        </div>

        <div className="col-span-12 xl:col-span-3 bg-white border-2 border-slate-200 p-6 flex flex-col justify-center items-center shadow-sm rounded-sm text-center">
           <div className="bg-slate-50 p-4 rounded-full mb-4">
             {entityType === 'customer' ? <Users size={32} className="text-slate-400" /> : <Truck size={32} className="text-slate-400" />}
           </div>
           <p className="text-[11px] font-black text-slate-400 tracking-[0.2em] uppercase mb-1">Entity Current Balance</p>
           <p className={cn("text-4xl font-black mono tracking-tighter", (entity?.currentBalance || 0) > 0 ? "text-red-600" : "text-emerald-600")}>
             {formatCurrency(entity?.currentBalance || 0)}
           </p>
           <div className="mt-4 flex items-center gap-2 px-3 py-1 bg-slate-100 rounded-full">
             <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
             <span className="text-[9px] font-black text-slate-500 uppercase tracking-widest">Live Sync Alpha</span>
           </div>
        </div>
      </div>

      <div className="flex-1 bg-white border-2 border-slate-200 overflow-hidden flex flex-col shadow-sm rounded-sm">
        <div className="overflow-x-auto overflow-y-auto h-full custom-scrollbar">
          <table className="w-full text-left border-collapse min-w-[1100px]">
            <thead className="sticky top-0 z-10 shadow-sm">
              <tr className="bg-slate-50 border-b-2 border-slate-100">
                <th className="px-6 py-5 text-[11px] font-black text-slate-400 uppercase tracking-widest">Date</th>
                <th className="px-6 py-5 text-[11px] font-black text-slate-400 uppercase tracking-widest">Reference Type</th>
                <th className="px-6 py-5 text-[11px] font-black text-slate-400 uppercase tracking-widest">Document #</th>
                <th className="px-6 py-5 text-[11px] font-black text-slate-400 uppercase tracking-widest">Description / Narration</th>
                <th className="px-6 py-5 text-[11px] font-black text-slate-400 uppercase tracking-widest text-right">Debit</th>
                <th className="px-6 py-5 text-[11px] font-black text-slate-400 uppercase tracking-widest text-right">Credit</th>
                <th className="px-6 py-5 text-[11px] font-black text-slate-800 uppercase tracking-widest text-right bg-slate-100/50">Running Net</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              <tr className="bg-emerald-50/30 font-bold italic text-emerald-800">
                <td className="px-6 py-5 text-xs font-mono">{startDate}</td>
                <td className="px-6 py-5 text-[10px] font-black uppercase tracking-widest">Opening Bal B/Fwd</td>
                <td></td>
                <td></td>
                <td className="px-6 py-5 text-right text-[13px] font-bold mono">{openingBalance > 0 ? formatCurrency(openingBalance) : '---'}</td>
                <td className="px-6 py-5 text-right text-[13px] font-bold mono">{openingBalance < 0 ? formatCurrency(Math.abs(openingBalance)) : '---'}</td>
                <td className="px-6 py-5 text-right text-[13px] font-black mono bg-slate-50/50">{formatCurrency(openingBalance)}</td>
              </tr>
              
              {entries.length === 0 && !loading && (
                <tr>
                  <td colSpan={7} className="px-6 py-32 text-center">
                    <div className="flex flex-col items-center opacity-30">
                      <div className="w-20 h-20 bg-slate-100 rounded-full flex items-center justify-center mb-6">
                        <Search size={32} />
                      </div>
                      <p className="serif-italic italic text-2xl text-slate-900 tracking-tight">Select an account entity and execute fetch.</p>
                      <p className="text-[11px] font-black uppercase tracking-[0.3em] mt-4 text-slate-400">Ledger awaits reconciliation</p>
                    </div>
                  </td>
                </tr>
              )}

              {entries.map((entry) => (
                <tr key={entry.id} className="hover:bg-slate-50/80 transition-colors group">
                  <td className="px-6 py-5 text-xs font-bold mono text-slate-400">{entry.date}</td>
                  <td className="px-6 py-5">
                    <div className="flex items-center gap-2">
                       <span className={cn(
                         "px-2 py-0.5 rounded-sm text-[9px] font-black uppercase tracking-tighter",
                         entry.debit > 0 ? "bg-red-50 text-red-600" : "bg-emerald-50 text-emerald-600"
                       )}>
                         {entry.type}
                       </span>
                    </div>
                  </td>
                  <td className="px-6 py-5">
                    <span className="text-[12px] font-black mono text-blue-600 hover:underline cursor-pointer tracking-tighter">{entry.reference}</span>
                  </td>
                  <td className="px-6 py-5 text-[11px] font-medium text-slate-600 italic truncate max-w-[250px]" title={entry.description}>{entry.description || '---'}</td>
                  <td className="px-6 py-5 text-right text-[13px] font-bold mono text-slate-900">
                    {entry.debit > 0 ? formatCurrency(entry.debit) : <span className="opacity-10 opacity-30 line-through">---</span>}
                  </td>
                  <td className="px-6 py-5 text-right text-[13px] font-bold mono text-slate-900">
                    {entry.credit > 0 ? formatCurrency(entry.credit) : <span className="opacity-10 opacity-30 line-through">---</span>}
                  </td>
                  <td className="px-6 py-5 text-right text-[13px] font-black mono text-slate-900 bg-slate-50/50 group-hover:bg-slate-100 transition-colors">
                    {formatCurrency(entry.balance)}
                  </td>
                </tr>
              ))}
            </tbody>
            {entries.length > 0 && (
              <tfoot className="sticky bottom-0 bg-slate-900 text-white z-10">
                <tr>
                  <td colSpan={4} className="px-6 py-6 text-[11px] font-black uppercase tracking-[0.3em] opacity-60 italic">Period Aggregate Magnitude Summary</td>
                  <td className="px-6 py-6 text-right text-sm font-black mono border-l border-white/5">
                    {formatCurrency(entries.reduce((sum, e) => sum + e.debit, 0))}
                  </td>
                  <td className="px-6 py-6 text-right text-sm font-black mono border-l border-white/5">
                    {formatCurrency(entries.reduce((sum, e) => sum + e.credit, 0))}
                  </td>
                  <td className="px-6 py-6 text-right text-[16px] font-black mono bg-white text-slate-900 border-l-4 border-slate-900">
                    {formatCurrency(entries[entries.length - 1].balance)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}
