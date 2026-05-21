import React, { useState, useEffect } from 'react';
import { collection, onSnapshot, query, orderBy, where, addDoc, doc, limit, runTransaction } from '../lib/firebase';
import { db } from '../lib/firebase';
import { Search, Plus, FileSpreadsheet, FileText, Wallet, ArrowDownCircle, ArrowUpCircle, X, Receipt, Search as SearchIcon, Filter, LayoutGrid, List as ListIcon, History, Eye, Pencil, Trash2, Printer, CheckCircle2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { formatCurrency, cn, handleFirestoreError, OperationType, formatDateTime, amountToWords } from '../lib/utils';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

interface Customer {
  id: string;
  name: string;
  currentBalance: number;
}

interface Invoice {
  id: string;
  invoiceNumber: string;
  total: number;
  date: string;
  status: string;
}

interface ReceiptVoucher {
  id: string;
  voucherNo: string;
  date: string;
  customerId: string;
  customerName: string;
  amount: number;
  paymentMethod: string;
  invoiceId?: string;
  reference: string;
  narration: string;
  status: 'Draft' | 'Posted';
  createdAt: string;
}

export function Receivables() {
  const [activeTab, setActiveTab] = useState<'aging' | 'vouchers'>('vouchers');
  const [vouchers, setVouchers] = useState<ReceiptVoucher[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [viewVoucher, setViewVoucher] = useState<ReceiptVoucher | null>(null);
  const [editMode, setEditMode] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    date: new Date().toISOString().split('T')[0],
    customerId: '',
    amount: 0,
    paymentMethod: 'Cash',
    invoiceId: '',
    reference: '',
    narration: ''
  });

  useEffect(() => {
    // Vouchers
    const qV = query(collection(db, 'receipt_vouchers'), orderBy('date', 'desc'), limit(500));
    const unsubV = onSnapshot(qV, (snap) => {
      setVouchers(snap.docs.map(d => ({ id: d.id, ...d.data() } as ReceiptVoucher)));
    });

    // Customers with balance
    const qC = query(collection(db, 'customers'), orderBy('name', 'asc'));
    const unsubC = onSnapshot(qC, (snap) => {
      setCustomers(snap.docs.map(d => ({ id: d.id, ...d.data() } as Customer)));
    });

    return () => { unsubV(); unsubC(); };
  }, []);

  // Fetch invoices for selected customer
  useEffect(() => {
    if (!formData.customerId) {
      setInvoices([]);
      return;
    }
    const qI = query(collection(db, 'invoices'), where('customerId', '==', formData.customerId), limit(50));
    const unsubI = onSnapshot(qI, (snap) => {
      setInvoices(snap.docs.map(d => ({ id: d.id, ...d.data() } as Invoice)));
    });
    return () => unsubI();
  }, [formData.customerId]);

  const totalReceivable = customers.reduce((sum, c) => sum + (c.currentBalance || 0), 0);
  const agingCustomers = customers.filter(c => (c.currentBalance || 0) > 0);
  const filteredVouchers = vouchers.filter(v => 
    v.customerName.toLowerCase().includes(searchTerm.toLowerCase()) ||
    v.voucherNo.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const selectedCustomer = customers.find(c => c.id === formData.customerId);
      if (!selectedCustomer) throw new Error("Select a valid customer");

      const voucherNo = editMode ? vouchers.find(v => v.id === editMode)?.voucherNo || `RV-${Date.now().toString().slice(-6)}` : `RV-${Date.now().toString().slice(-6)}`;
      
      await runTransaction(db, async (transaction) => {
        const customerRef = doc(db, 'customers', selectedCustomer.id);
        const currentBal = selectedCustomer.currentBalance || 0;

        if (editMode) {
          const oldVoucher = vouchers.find(v => v.id === editMode);
          if (!oldVoucher) throw new Error("Old voucher not found");
          
          // Revert old balance
          transaction.update(customerRef, {
            currentBalance: currentBal + oldVoucher.amount - formData.amount
          });

          // Update Voucher
          const voucherRef = doc(db, 'receipt_vouchers', editMode);
          transaction.update(voucherRef, {
            ...formData,
            customerName: selectedCustomer.name,
            updatedAt: new Date().toISOString()
          });
        } else {
          // 1. Create Receipt Voucher
          const voucherRef = doc(collection(db, 'receipt_vouchers'));
          transaction.set(voucherRef, {
            ...formData,
            voucherNo,
            customerName: selectedCustomer.name,
            status: 'Posted',
            createdAt: new Date().toISOString()
          });

          // 2. Update Customer Balance
          transaction.update(customerRef, {
            currentBalance: currentBal - formData.amount
          });

          // 3. Create Bank Transaction Record
          const bankTxRef = doc(collection(db, 'bank_transactions'));
          transaction.set(bankTxRef, {
            type: 'deposit',
            description: `REC: ${voucherNo} - ${selectedCustomer.name}`,
            amount: formData.amount,
            date: formData.date,
            reference: formData.reference,
            account: formData.paymentMethod === 'Cash' ? 'MAIN_CASH' : 'PRIMARY_BANK',
            createdAt: new Date().toISOString()
          });
        }
      });

      setIsModalOpen(false);
      setEditMode(null);
      setFormData({
        date: new Date().toISOString().split('T')[0],
        customerId: '',
        amount: 0,
        paymentMethod: 'Cash',
        invoiceId: '',
        reference: '',
        narration: ''
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'receipt_vouchers');
    } finally {
      setLoading(false);
    }
  };

  const exportVouchersExcel = () => {
    const wsData = [
      ["RECEIPT VOUCHER REGISTER"],
      [`Generated: ${new Date().toLocaleString()}`],
      [],
      ['Voucher No', 'Date', 'Customer Name', 'Amount', 'Method', 'Reference']
    ];
    filteredVouchers.forEach(v => {
      wsData.push([v.voucherNo, v.date, v.customerName, v.amount, v.paymentMethod, v.reference || '']);
    });
    const ws = XLSX.utils.aoa_to_sheet(wsData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Receipts");
    XLSX.writeFile(wb, "Receipt_Vouchers.xlsx");
  };

  const exportVouchersPDF = () => {
    const doc = new jsPDF();
    doc.text("Receipt Voucher Register", 14, 20);
    autoTable(doc, {
      startY: 30,
      head: [['Voucher No', 'Date', 'Customer', 'Amount', 'Method']],
      body: filteredVouchers.map(v => [v.voucherNo, v.date, v.customerName, formatCurrency(v.amount), v.paymentMethod])
    });
    doc.save("Receipt_Vouchers.pdf");
  };

  const handleDelete = async (voucher: ReceiptVoucher) => {
    if (!confirm(`Are you sure you want to delete ${voucher.voucherNo}? Customer balance will be reverted.`)) return;
    
    try {
      await runTransaction(db, async (transaction) => {
        const customerRef = doc(db, 'customers', voucher.customerId);
        const customerDoc = await transaction.get(customerRef);
        
        if (customerDoc.exists()) {
          transaction.update(customerRef, {
            currentBalance: (customerDoc.data().currentBalance || 0) + voucher.amount
          });
        }
        
        transaction.delete(doc(db, 'receipt_vouchers', voucher.id));
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'receipt_vouchers');
    }
  };

  const printSingleVoucher = (v: ReceiptVoucher) => {
    const doc = new jsPDF();
    
    // Header
    doc.setFontSize(22);
    doc.text("RECEIPT VOUCHER", 105, 20, { align: 'center' });
    doc.setFontSize(10);
    doc.rect(10, 25, 190, 40);
    
    doc.text(`Voucher No: ${v.voucherNo}`, 15, 35);
    doc.text(`Date: ${v.date}`, 150, 35);
    doc.text(`Customer: ${v.customerName}`, 15, 45);
    doc.text(`Method: ${v.paymentMethod}`, 15, 55);
    doc.text(`Reference: ${v.reference || 'N/A'}`, 150, 55);

    // Body
    doc.rect(10, 70, 190, 40);
    doc.setFontSize(14);
    doc.text(`AMOUNT RECEIVED: ${formatCurrency(v.amount)}`, 105, 85, { align: 'center' });
    doc.setFontSize(9);
    doc.text(`Amount in words: ${amountToWords(v.amount).toUpperCase()} ONLY`, 15, 100);

    doc.text(`Narration: ${v.narration || '---'}`, 15, 115);
    
    // Footer
    doc.text("Receiver's Signature", 30, 160);
    doc.line(15, 155, 60, 155);
    doc.text("Authorised Signature", 150, 160);
    doc.line(140, 155, 185, 155);

    doc.save(`${v.voucherNo}.pdf`);
  };

  return (
    <div className="h-full flex flex-col p-6 overflow-hidden">
          <div className="flex justify-between items-end mb-8 shrink-0">
        <div>
          <h1 className="text-[20px] font-bold tracking-tighter uppercase italic serif-italic">Receivables Node</h1>
          <p className="text-[8px] font-bold opacity-40 uppercase tracking-widest mt-1">Lifecycle Management: Receipts & Aging Control</p>
        </div>
        <div className="flex gap-2">
          <div className="bg-high-sidebar p-1 border border-high-ink flex items-center gap-1 shadow-sm">
            <button 
              onClick={() => setActiveTab('vouchers')}
              className={cn(
                "p-2 text-[10px] font-bold uppercase tracking-widest transition-all px-4",
                activeTab === 'vouchers' ? "bg-high-ink text-high-bg" : "opacity-40 hover:opacity-100"
              )}
            >
              <History size={14} className="mb-1 mx-auto" />
              History
            </button>
            <button 
              onClick={() => setActiveTab('aging')}
              className={cn(
                "p-2 text-[10px] font-bold uppercase tracking-widest transition-all px-4",
                activeTab === 'aging' ? "bg-high-ink text-high-bg" : "opacity-40 hover:opacity-100"
              )}
            >
              <FileText size={14} className="mb-1 mx-auto" />
              Aging
            </button>
          </div>
          {activeTab === 'vouchers' && (
            <div className="flex gap-1">
              <button 
                onClick={() => exportVouchersExcel()}
                className="bg-slate-200 text-slate-800 p-3 border-2 border-slate-300 hover:bg-slate-300 transition-all cursor-pointer shadow-lg flex items-center gap-2 text-[10px] uppercase font-bold"
                title="Export Excel"
              >
                <FileSpreadsheet size={16} />
              </button>
              <button 
                onClick={() => exportVouchersPDF()}
                className="bg-slate-200 text-slate-800 p-3 border-2 border-slate-300 hover:bg-slate-300 transition-all cursor-pointer shadow-lg flex items-center gap-2 text-[10px] uppercase font-bold"
                title="Export PDF"
              >
                <Printer size={16} />
              </button>
            </div>
          )}
          <button 
            onClick={() => {
              setEditMode(null);
              setFormData({
                date: new Date().toISOString().split('T')[0],
                customerId: '',
                amount: 0,
                paymentMethod: 'Cash',
                invoiceId: '',
                reference: '',
                narration: ''
              });
              setIsModalOpen(true);
            }}
            className="bg-green-700 text-white px-5 py-3 border-2 border-green-800 text-[11px] font-bold uppercase tracking-widest hover:bg-green-600 transition-all cursor-pointer shadow-lg flex items-center gap-2"
          >
            <Plus size={16} />
            Receive Payment [+]
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6 shrink-0">
        <div className="bg-high-sidebar p-6 border-2 border-high-ink shadow-[4px_4px_0_0_rgba(20,20,20,0.05)]">
          <p className="text-[10px] font-bold opacity-40 uppercase tracking-widest mb-1">Total Outstanding</p>
          <p className="text-3xl font-bold text-red-700 mono">{formatCurrency(totalReceivable)}</p>
          <div className="mt-2 flex items-center gap-2 text-[10px] font-bold text-red-600/60 italic uppercase">
            <ArrowUpCircle size={12} />
            Aggregate Debt Magnitude
          </div>
        </div>
        <div className="bg-high-sidebar p-6 border-2 border-high-ink shadow-[4px_4px_0_0_rgba(20,20,20,0.05)]">
          <p className="text-[10px] font-bold opacity-40 uppercase tracking-widest mb-1">Active Debtors</p>
          <p className="text-3xl font-bold text-high-ink mono">{agingCustomers.length}</p>
          <p className="mt-2 text-[10px] font-bold opacity-40 uppercase tracking-widest">Entities with Debit Balance</p>
        </div>
        <div className="bg-high-sidebar p-6 border-2 border-high-ink shadow-[4px_4px_0_0_rgba(20,20,20,0.05)]">
          <p className="text-[10px] font-bold opacity-40 uppercase tracking-widest mb-1">Receipt Velocity</p>
          <p className="text-3xl font-bold text-green-700 mono">
            {formatCurrency(vouchers.slice(0,5).reduce((s, v) => s + (v.amount || 0), 0))}
          </p>
          <p className="mt-2 text-[10px] font-bold opacity-40 uppercase tracking-widest">Recent Inflow Volume</p>
        </div>
      </div>

      {activeTab === 'vouchers' ? (
        <div className="bg-high-bg border-2 border-high-ink flex-1 flex flex-col overflow-hidden">
          <div className="h-12 border-b border-high-ink flex items-center bg-high-sidebar shrink-0">
            <div className="relative h-full flex-1">
              <SearchIcon className="absolute left-4 top-1/2 -translate-y-1/2 opacity-30" size={14} />
              <input 
                type="text" 
                placeholder="Lookup Receipts by Customer or Voucher ID..." 
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full h-full pl-10 pr-4 bg-transparent text-xs font-bold focus:outline-none focus:bg-white/50 transition-all uppercase tracking-tight"
              />
            </div>
            <button className="h-full px-6 bg-high-ink text-high-bg text-[10px] font-bold uppercase tracking-widest hover:invert transition-all border-l border-high-ink">
              Execute Search
            </button>
          </div>

          <div className="flex-1 overflow-y-auto custom-scrollbar">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10 bg-high-pane">
                <tr className="border-b border-high-ink">
                  <th className="px-6 py-3 text-[10px] font-bold uppercase tracking-widest opacity-60">ID / Date</th>
                  <th className="px-6 py-3 text-[10px] font-bold uppercase tracking-widest opacity-60">Customer Entity</th>
                  <th className="px-6 py-3 text-[10px] font-bold uppercase tracking-widest opacity-60">Method / Ref</th>
                  <th className="px-6 py-3 text-[10px] font-bold uppercase tracking-widest opacity-60 text-right">Inflow Magnitude</th>
                  <th className="px-6 py-3 text-[10px] font-bold uppercase tracking-widest opacity-60 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-high-line">
                {filteredVouchers.map((v) => (
                  <tr key={v.id} className="hover:bg-black/5 transition-colors group">
                    <td className="px-6 py-4">
                      <div className="flex flex-col">
                        <span className="mono text-xs font-bold text-blue-700">{v.voucherNo}</span>
                        <span className="text-[10px] opacity-40">{v.date}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex flex-col">
                        <span className="text-sm font-bold uppercase tracking-tighter">{v.customerName}</span>
                        {(v.narration || v.invoiceId) && (
                          <div className="flex items-center gap-2 mt-0.5">
                            {v.invoiceId && <span className="bg-blue-100 text-blue-800 text-[9px] px-1 font-bold rounded">INV: {v.invoiceId}</span>}
                            <span className="text-[9px] opacity-40 italic truncate max-w-[200px]">{v.narration}</span>
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex flex-col">
                        <span className="text-[10px] font-bold uppercase">{v.paymentMethod}</span>
                        <span className="mono text-[9px] opacity-40">{v.reference || '---'}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex flex-col">
                        <span className="mono text-sm font-bold text-green-700">
                          {formatCurrency(v.amount)}
                        </span>
                        <span className="text-[9px] font-bold opacity-30 tracking-[0.2em] uppercase mt-0.5">Clearing Action</span>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button onClick={() => setViewVoucher(v)} className="p-2 hover:bg-blue-100 text-blue-600 transition-colors" title="View"><Eye size={14}/></button>
                        <button 
                          onClick={() => {
                            setEditMode(v.id);
                            setFormData({
                              date: v.date,
                              customerId: v.customerId,
                              amount: v.amount,
                              paymentMethod: v.paymentMethod,
                              invoiceId: v.invoiceId || '',
                              reference: v.reference,
                              narration: v.narration
                            });
                            setIsModalOpen(true);
                          }}
                          className="p-2 hover:bg-orange-100 text-orange-600 transition-colors" 
                          title="Edit"
                        >
                          <Pencil size={14}/>
                        </button>
                        <button onClick={() => printSingleVoucher(v)} className="p-2 hover:bg-slate-100 text-slate-600 transition-colors" title="Print"><Printer size={14}/></button>
                        <button onClick={() => handleDelete(v)} className="p-2 hover:bg-red-100 text-red-600 transition-colors" title="Delete"><Trash2 size={14}/></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-high-bg border-2 border-high-ink flex-1 flex flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto custom-scrollbar">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10 bg-high-pane">
                <tr className="border-b border-high-ink">
                  <th className="px-6 py-3 text-[10px] font-bold uppercase tracking-widest opacity-60">Customer Identity</th>
                  <th className="px-6 py-3 text-[10px] font-bold uppercase tracking-widest opacity-60 text-right">Debit Magnitude</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-high-line">
                {agingCustomers.map((c) => (
                  <tr key={c.id}>
                    <td className="px-6 py-4">
                      <span className="text-sm font-bold uppercase tracking-tighter">{c.name}</span>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <span className="mono text-sm font-bold text-red-700">{formatCurrency(c.currentBalance)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-0">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setIsModalOpen(false)} className="absolute inset-0 bg-high-ink/40 backdrop-blur-[2px]" />
            <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="relative w-full max-w-lg bg-high-sidebar border-2 border-high-ink shadow-2xl">
              <div className="bg-high-ink p-4 flex justify-between items-center text-high-bg">
                <h2 className="text-lg font-bold uppercase italic serif-italic">Receipt Voucher Entry</h2>
                <button onClick={() => setIsModalOpen(false)} className="cursor-pointer hover:rotate-90 transition-transform"><X size={20} /></button>
              </div>

              <form onSubmit={handleSubmit} className="p-8 space-y-5">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-[10px] font-bold opacity-40 uppercase tracking-widest mb-1 block">Entry Date</label>
                    <input type="date" required value={formData.date} onChange={(e) => setFormData({...formData, date: e.target.value})} className="w-full px-3 py-2.5 bg-white border border-high-ink text-sm font-bold" />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold opacity-40 uppercase tracking-widest mb-1 block">Payment Method</label>
                    <select value={formData.paymentMethod} onChange={(e) => setFormData({...formData, paymentMethod: e.target.value})} className="w-full px-3 py-2.5 bg-white border border-high-ink text-[11px] font-bold uppercase">
                      <option>Cash</option>
                      <option>Bank</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-bold opacity-40 uppercase tracking-widest mb-1 block">Customer Entity</label>
                  <select required value={formData.customerId} onChange={(e) => setFormData({...formData, customerId: e.target.value})} className="w-full px-3 py-2.5 bg-white border border-high-ink text-sm font-bold uppercase">
                    <option value="">Select Customer...</option>
                    {customers.map(c => (
                      <option key={c.id} value={c.id}>{c.name} (Bal: {formatCurrency(c.currentBalance || 0)})</option>
                    ))}
                  </select>
                </div>

                {formData.customerId && (
                  <div>
                    <label className="text-[10px] font-bold opacity-40 uppercase tracking-widest mb-1 block">Link to Invoice (Optional)</label>
                    <select value={formData.invoiceId} onChange={(e) => setFormData({...formData, invoiceId: e.target.value})} className="w-full px-3 py-2.5 bg-white border border-high-ink text-sm font-bold uppercase">
                      <option value="">No Invoice Link</option>
                      {invoices.map(inv => (
                        <option key={inv.id} value={inv.invoiceNumber}>{inv.invoiceNumber} - {formatCurrency(inv.total)} ({inv.date})</option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-[10px] font-bold opacity-40 uppercase tracking-widest mb-1 block">Magnitude (OMR)</label>
                    <input type="number" step="0.001" required value={formData.amount} onChange={(e) => setFormData({...formData, amount: Number(e.target.value)})} className="w-full px-3 py-2.5 bg-white border border-high-ink text-sm font-bold mono" />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold opacity-40 uppercase tracking-widest mb-1 block">Ref / Chq No</label>
                    <input type="text" value={formData.reference} onChange={(e) => setFormData({...formData, reference: e.target.value})} className="w-full px-3 py-2.5 bg-white border border-high-ink text-sm font-bold uppercase" placeholder="OPTIONAL_REF" />
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-bold opacity-40 uppercase tracking-widest mb-1 block">Narration</label>
                  <textarea value={formData.narration} onChange={(e) => setFormData({...formData, narration: e.target.value})} className="w-full px-3 py-2 border border-high-ink text-xs font-semibold h-20 resize-none uppercase" placeholder="Internal annotations..." />
                </div>

                <div className="pt-4 flex gap-3">
                  <button type="button" onClick={() => { setIsModalOpen(false); setEditMode(null); }} className="flex-1 py-4 border-2 border-high-ink text-[10px] font-bold uppercase tracking-widest hover:bg-black/5 transition-all">Abort Entry</button>
                  <button type="submit" disabled={loading} className={cn("flex-1 py-4 bg-high-ink text-high-bg text-[10px] font-bold uppercase tracking-widest hover:invert transition-all", loading && "opacity-50 pointer-events-none")}>
                    {loading ? 'Committing Data...' : editMode ? 'Update Voucher' : 'Post Voucher [F8]'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {viewVoucher && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setViewVoucher(null)} className="absolute inset-0 bg-high-ink/40 backdrop-blur-[2px]" />
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }} className="relative w-full max-w-2xl bg-white border-2 border-high-ink shadow-2xl p-8">
              <div className="flex justify-between items-start mb-8">
                <div>
                  <h2 className="text-3xl font-bold uppercase italic serif-italic text-blue-700">Receipt Voucher</h2>
                  <p className="mono font-bold opacity-40 mt-1">{viewVoucher.voucherNo}</p>
                </div>
                <div className="text-right">
                  <p className="text-[10px] font-black opacity-30 uppercase tracking-widest mb-1">Entry Status</p>
                  <span className="bg-green-100 text-green-800 text-[10px] font-bold px-3 py-1 uppercase border border-green-200">POSTED_SYSTEM</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-12 mb-12">
                <div className="space-y-4">
                  <div>
                    <label className="text-[10px] font-black opacity-30 uppercase tracking-[0.2em] block mb-1">Customer / Entity</label>
                    <p className="text-lg font-bold uppercase tracking-tight">{viewVoucher.customerName}</p>
                  </div>
                  <div>
                    <label className="text-[10px] font-black opacity-30 uppercase tracking-[0.2em] block mb-1">Settlement Date</label>
                    <p className="text-sm font-bold mono">{viewVoucher.date}</p>
                  </div>
                </div>
                <div className="space-y-4">
                  <div>
                    <label className="text-[10px] font-black opacity-30 uppercase tracking-[0.2em] block mb-1">Payment Protocol</label>
                    <p className="text-sm font-bold flex items-center gap-2">
                       <span className="uppercase">{viewVoucher.paymentMethod}</span>
                       <span className="mono opacity-40">({viewVoucher.reference || 'NO_REF'})</span>
                    </p>
                  </div>
                  {viewVoucher.invoiceId && (
                    <div>
                      <label className="text-[10px] font-black opacity-30 uppercase tracking-[0.2em] block mb-1">Linked Invoice</label>
                      <p className="text-sm font-bold text-blue-700 underline underline-offset-4">{viewVoucher.invoiceId}</p>
                    </div>
                  )}
                </div>
              </div>

              <div className="bg-slate-50 border-2 border-dashed border-slate-200 p-8 text-center mb-8">
                <p className="text-[10px] font-black opacity-30 uppercase tracking-[0.3em] mb-4">Magnitude Authenticated</p>
                <p className="text-5xl font-black text-slate-900 mono tracking-tighter">{formatCurrency(viewVoucher.amount)}</p>
                <p className="mt-4 text-[11px] font-bold italic opacity-60 max-w-md mx-auto line-clamp-2">
                   "{amountToWords(viewVoucher.amount).toUpperCase()} ONLY"
                </p>
              </div>

              {viewVoucher.narration && (
                <div className="mb-8 p-4 bg-yellow-50/50 border-l-4 border-yellow-400">
                  <p className="text-[10px] font-black opacity-30 uppercase tracking-widest mb-1">Audit Ledger Annotations</p>
                  <p className="text-xs font-semibold text-slate-800 uppercase italic leading-relaxed">{viewVoucher.narration}</p>
                </div>
              )}

              <div className="flex gap-4">
                <button onClick={() => setViewVoucher(null)} className="flex-1 py-4 border-2 border-high-ink text-[11px] font-black uppercase tracking-[0.2em] hover:bg-black/5 transition-all">Dismiss View</button>
                <button onClick={() => { printSingleVoucher(viewVoucher); setViewVoucher(null); }} className="flex-1 py-4 bg-high-ink text-high-bg text-[11px] font-black uppercase tracking-[0.2em] hover:invert transition-all flex items-center justify-center gap-2">
                  <Printer size={16}/>
                  Generate Token
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
