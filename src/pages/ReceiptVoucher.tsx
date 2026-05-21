import React, { useState, useEffect } from 'react';
import { 
  collection, 
  query, 
  orderBy, 
  onSnapshot, 
  addDoc, 
  doc, 
  getDocs, 
  where, 
  limit,
  Timestamp,
  runTransaction
} from '../lib/firebase';
import { db } from '../lib/firebase';
import { 
  Plus, 
  Edit2, 
  Search, 
  Save, 
  Check, 
  Trash2, 
  FileText as FilePdf, 
  FileSpreadsheet, 
  Eye, 
  Printer, 
  ChevronLeft, 
  ChevronRight, 
  ChevronsLeft, 
  ChevronsRight,
  FileText,
  Settings as SettingsIcon,
  X,
  User
} from 'lucide-react';
import { cn, formatCurrency, handleFirestoreError, OperationType, amountToWords } from '../lib/utils';
import { motion, AnimatePresence } from 'motion/react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';

interface ReceiptVoucherData {
  id: string;
  voucherNo: string;
  date: string;
  customerId: string;
  customerName: string;
  amount: number;
  narration: string;
  status: string;
  createdAt: any;
}

interface Customer {
  id: string;
  name: string;
}

export function ReceiptVoucher() {
  const [vouchers, setVouchers] = useState<ReceiptVoucherData[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [showCustomerSearch, setShowCustomerSearch] = useState(false);
  const [showFindModal, setShowFindModal] = useState(false);
  const [findSearchTerm, setFindSearchTerm] = useState('');
  const [selectedViewVoucher, setSelectedViewVoucher] = useState<ReceiptVoucherData | null>(null);
  
  const [formData, setFormData] = useState({
    customerId: '',
    customerName: '',
    amount: 0,
    narration: '',
    date: new Date().toISOString().split('T')[0]
  });

  useEffect(() => {
    // Fetch Customers
    const unsubCustomers = onSnapshot(collection(db, 'customers'), (snap) => {
      setCustomers(snap.docs.map(d => ({ id: d.id, name: d.data().name })));
    });

    // Fetch Recent Vouchers
    const q = query(collection(db, 'receipt_vouchers'), orderBy('createdAt', 'desc'), limit(50));
    const unsubVouchers = onSnapshot(q, (snap) => {
      setVouchers(snap.docs.map(d => ({ id: d.id, ...d.data() } as ReceiptVoucherData)));
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, 'receipt_vouchers');
    });

    return () => {
      unsubCustomers();
      unsubVouchers();
    };
  }, []);

  const handleConfirm = async () => {
    if (!formData.customerId || formData.amount <= 0) {
      alert("Please select a customer and enter an amount.");
      return;
    }

    setLoading(true);
    try {
      const voucherNo = `CRN-${Math.floor(100000 + Math.random() * 900000)}`;
      
      await runTransaction(db, async (transaction) => {
        const customerRef = doc(db, 'customers', formData.customerId);
        const customerDoc = await transaction.get(customerRef);
        if (!customerDoc.exists()) throw new Error("Customer not found");

        const currentBalance = customerDoc.data().currentBalance || 0;
        
        // 1. Create Receipt Voucher
        const voucherRef = doc(collection(db, 'receipt_vouchers'));
        transaction.set(voucherRef, {
          ...formData,
          voucherNo,
          status: 'Posted',
          createdAt: Timestamp.now()
        });

        // 2. Update Customer Balance
        transaction.update(customerRef, {
          currentBalance: currentBalance - formData.amount
        });

        // 3. Log Bank Transaction
        const bankTxRef = doc(collection(db, 'bank_transactions'));
        transaction.set(bankTxRef, {
          type: 'deposit',
          amount: formData.amount,
          date: formData.date,
          description: `Receipt: ${voucherNo} - ${formData.customerName}`,
          reference: voucherNo,
          account: 'MAIN_CASH',
          createdAt: Timestamp.now()
        });
      });

      // Reset form
      setFormData({
        customerId: '',
        customerName: '',
        amount: 0,
        narration: '',
        date: new Date().toISOString().split('T')[0]
      });
      alert("Voucher Posted Successfully!");
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'receipt_vouchers');
    } finally {
      setLoading(false);
    }
  };

  const exportPDF = (voucher?: ReceiptVoucherData) => {
    const doc = new jsPDF('p', 'mm', 'a4');
    
    if (voucher) {
      // Single Voucher Export
      doc.setFontSize(22);
      doc.setTextColor(51, 65, 85);
      doc.text("RECEIPT VOUCHER", 105, 30, { align: 'center' });
      
      doc.setFontSize(10);
      doc.setTextColor(100);
      doc.text(`Voucher No: ${voucher.voucherNo}`, 20, 50);
      doc.text(`Date: ${voucher.date}`, 20, 55);
      
      doc.line(20, 60, 190, 60);
      
      doc.setFontSize(12);
      doc.setTextColor(0);
      doc.text("Received From:", 20, 75);
      doc.setFontSize(14);
      doc.text(voucher.customerName, 20, 82);
      
      doc.setFontSize(12);
      doc.text("Amount:", 20, 100);
      doc.setFontSize(18);
      doc.setTextColor(37, 99, 235);
      doc.text(formatCurrency(voucher.amount), 20, 110);
      
      doc.setFontSize(10);
      doc.setTextColor(100);
      doc.text("Amount in Words:", 20, 120);
      doc.setTextColor(0);
      doc.text(amountToWords(voucher.amount) + " OMR ONLY", 20, 125);
      
      doc.setFontSize(12);
      doc.text("Narration / Memo:", 20, 145);
      doc.setFontSize(10);
      doc.setTextColor(100);
      doc.text(voucher.narration || "No remarks provided", 20, 152, { maxWidth: 170 });
      
      doc.line(20, 180, 190, 180);
      doc.text("Customer Signature", 50, 200, { align: 'center' });
      doc.text("Authorized Signature", 160, 200, { align: 'center' });
      
      doc.save(`${voucher.voucherNo}.pdf`);
    } else {
      // List Export
      doc.text("Receipt Voucher Report", 14, 20);
      autoTable(doc, {
        startY: 30,
        head: [['Date', 'Note #', 'Recipient Name', 'Remarks', 'Amount']],
        body: vouchers.map(v => [v.date, v.voucherNo, v.customerName, v.narration, formatCurrency(v.amount)])
      });
      doc.save("Receipt_Vouchers.pdf");
    }
  };

  const printVoucher = (voucher: ReceiptVoucherData) => {
    const doc = new jsPDF('p', 'mm', 'a4');
    
    // Header
    doc.setFontSize(22);
    doc.setTextColor(51, 65, 85);
    doc.text("RECEIPT VOUCHER", 105, 30, { align: 'center' });
    
    doc.setFontSize(10);
    doc.setTextColor(100);
    doc.text(`Voucher No: ${voucher.voucherNo}`, 20, 50);
    doc.text(`Date: ${voucher.date}`, 20, 55);
    
    doc.line(20, 60, 190, 60);
    
    doc.setFontSize(12);
    doc.setTextColor(0);
    doc.text("Received From:", 20, 75);
    doc.setFontSize(14);
    doc.text(voucher.customerName, 20, 82);
    
    doc.setFontSize(12);
    doc.text("Amount:", 20, 100);
    doc.setFontSize(18);
    doc.setTextColor(37, 99, 235);
    doc.text(formatCurrency(voucher.amount), 20, 110);
    
    doc.setFontSize(10);
    doc.setTextColor(100);
    doc.text("Amount in Words:", 20, 120);
    doc.setTextColor(0);
    doc.text(amountToWords(voucher.amount) + " OMR ONLY", 20, 125);
    
    doc.setFontSize(12);
    doc.text("Narration / Memo:", 20, 145);
    doc.setFontSize(10);
    doc.setTextColor(100);
    doc.text(voucher.narration || "No remarks provided", 20, 152, { maxWidth: 170 });
    
    doc.line(20, 180, 190, 180);
    doc.text("Customer Signature", 50, 200, { align: 'center' });
    doc.text("Authorized Signature", 160, 200, { align: 'center' });
    
    window.open(doc.output('bloburl'), '_blank');
  };

  const filteredCustomers = customers.filter(c => 
    c.name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const filteredVouchersForFind = vouchers.filter(v => 
    v.customerName.toLowerCase().includes(findSearchTerm.toLowerCase()) ||
    v.voucherNo.toLowerCase().includes(findSearchTerm.toLowerCase())
  );

  return (
    <div className="h-full flex flex-col bg-[#DAD9D6]">
      {/* Top Bar / Toolbar */}
      <div className="bg-white border-b border-high-ink/20 px-6 py-2 flex items-center justify-between shadow-sm shrink-0">
        <div className="flex items-center gap-1">
          <ToolbarButton 
            icon={Plus} 
            label="New" 
            active={!selectedViewVoucher} 
            onClick={() => setSelectedViewVoucher(null)}
          />
          <ToolbarButton icon={Edit2} label="Edit" disabled />
          <ToolbarButton 
            icon={Search} 
            label="Find" 
            onClick={() => setShowFindModal(true)} 
          />
          <div className="w-px h-8 bg-high-ink/10 mx-2" />
          <ToolbarButton icon={Save} label="Save" disabled />
          <ToolbarButton icon={Check} label="Post" disabled />
          <ToolbarButton icon={Trash2} label="Delete" disabled />
          <div className="w-px h-8 bg-high-ink/10 mx-2" />
          <ToolbarButton 
            icon={FilePdf} 
            label="Exp. PDF" 
            onClick={() => exportPDF(selectedViewVoucher || undefined)} 
          />
          <ToolbarButton icon={FileSpreadsheet} label="Exp. Excel" />
          <ToolbarButton icon={Eye} label="Preview" onClick={() => selectedViewVoucher && printVoucher(selectedViewVoucher)} />
          <ToolbarButton icon={Printer} label="Print" onClick={() => selectedViewVoucher && printVoucher(selectedViewVoucher)} />
          <div className="w-px h-8 bg-high-ink/10 mx-2" />
          <div className="flex items-center gap-0.5">
            <ToolbarButton icon={ChevronsLeft} label="First" disabled small />
            <ToolbarButton icon={ChevronLeft} label="Prev" disabled small />
            <ToolbarButton icon={ChevronRight} label="Next" disabled small />
            <ToolbarButton icon={ChevronsRight} label="Last" disabled small />
          </div>
        </div>
      </div>

      <div className="px-6 py-4 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-4">
          <h1 className="text-xl font-bold tracking-tight uppercase italic serif-italic">Receipt Voucher</h1>
          <div className="flex items-center gap-2">
            <button className="p-2 bg-white border border-high-ink/20 rounded shadow-sm hover:bg-slate-50">
              <FileText size={18} className="text-orange-600" />
            </button>
            <button className="p-2 bg-white border border-high-ink/20 rounded shadow-sm hover:bg-slate-50">
              <SettingsIcon size={18} className="text-slate-600" />
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 flex gap-6 px-6 pb-6 overflow-hidden">
        {/* Left Side: Form or View Mode */}
        <div className="w-1/3 flex flex-col gap-4 overflow-hidden">
          <AnimatePresence mode="wait">
            {selectedViewVoucher ? (
              <motion.div 
                key="view-mode"
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="bg-white border border-high-ink/10 shadow-sm overflow-hidden flex flex-col h-full bg-[repeating-linear-gradient(45deg,#fafbfc,#fafbfc_10px,#ffffff_10px,#ffffff_20px)]"
              >
                <div className="bg-blue-600 px-4 py-2 flex items-center justify-between">
                  <h2 className="text-[10px] font-black uppercase tracking-widest text-white">Voucher View Mode</h2>
                  <button onClick={() => setSelectedViewVoucher(null)} className="text-white/80 hover:text-white">
                    <X size={14} />
                  </button>
                </div>
                
                <div className="p-8 space-y-10 flex-1 overflow-auto custom-scrollbar">
                  <div className="flex justify-between items-start">
                    <div>
                      <h3 className="text-2xl font-black text-slate-800 tracking-tighter">RECEIPT</h3>
                      <p className="text-[10px] font-bold text-blue-600 uppercase tracking-widest mt-1">Official Document</p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-black text-slate-400 uppercase tracking-widest">Number</p>
                      <p className="text-lg font-black text-slate-900 mono">{selectedViewVoucher.voucherNo}</p>
                    </div>
                  </div>

                  <div className="space-y-1 pt-4 border-t border-slate-100">
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Date</p>
                        <p className="text-sm font-bold text-slate-700">{selectedViewVoucher.date}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Status</p>
                        <span className="px-2 py-0.5 bg-green-100 text-green-700 text-[9px] font-black uppercase rounded-full">
                          {selectedViewVoucher.status}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="p-4 bg-slate-900 text-white rounded-lg shadow-xl shadow-blue-900/10">
                    <p className="text-[9px] font-black text-blue-400 uppercase tracking-widest mb-2">Paid By (Customer)</p>
                    <p className="text-lg font-black uppercase tracking-tight leading-none">{selectedViewVoucher.customerName}</p>
                  </div>

                  <div className="space-y-6">
                    <div>
                      <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Amount Paid</p>
                      <div className="flex items-baseline gap-2">
                        <p className="text-4xl font-black text-blue-600 tracking-tighter mono">
                          {formatCurrency(selectedViewVoucher.amount)}
                        </p>
                        <span className="text-sm font-black text-slate-400 tracking-tighter">OMR</span>
                      </div>
                      <p className="text-[10px] font-bold text-slate-400 italic mt-1 border-t border-slate-50 pt-1">
                        {amountToWords(selectedViewVoucher.amount)} OMANI RIALS ONLY
                      </p>
                    </div>

                    <div>
                      <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Narration</p>
                      <div className="p-3 bg-white border border-slate-100 rounded text-xs font-medium text-slate-600 italic">
                        {selectedViewVoucher.narration || "No remarks entered for this transaction."}
                      </div>
                    </div>
                  </div>

                  <div className="pt-12 flex justify-between">
                    <div className="w-32 border-t-2 border-slate-900 pt-1 text-[9px] font-black uppercase text-center">Cashier</div>
                    <div className="w-32 border-t-2 border-slate-900 pt-1 text-[9px] font-black uppercase text-center">Authorized</div>
                  </div>
                </div>
                
                <div className="p-4 border-t border-slate-100 bg-slate-50 flex gap-2">
                  <button 
                    onClick={() => printVoucher(selectedViewVoucher)}
                    className="flex-1 py-2 bg-slate-900 text-white text-[10px] font-black uppercase tracking-widest flex items-center justify-center gap-2 rounded hover:bg-slate-800 transition-colors"
                  >
                    <Printer size={14} /> Print Voucher
                  </button>
                  <button 
                    onClick={() => exportPDF(selectedViewVoucher)}
                    className="flex-1 py-2 bg-white border border-slate-200 text-slate-600 text-[10px] font-black uppercase tracking-widest flex items-center justify-center gap-2 rounded hover:bg-slate-50 transition-colors"
                  >
                    <FilePdf size={14} /> Export PDF
                  </button>
                </div>
              </motion.div>
            ) : (
              <motion.div 
                key="form-mode"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="bg-white border border-high-ink/10 shadow-sm overflow-hidden flex flex-col"
              >
                <div className="bg-[#E2E8F0] px-4 py-2 border-b border-high-ink/10">
                  <h2 className="text-[10px] font-black uppercase tracking-widest text-slate-600">Voucher Details</h2>
                </div>
                
                <div className="p-6 space-y-6">
                  {/* Recipient */}
                  <div className="space-y-1.5 relative">
                    <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Recipient (Customer)</label>
                    <div className="relative">
                      <div className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
                        <User size={16} />
                      </div>
                      <input 
                        type="text" 
                        placeholder="Search name..." 
                        value={formData.customerName || searchTerm}
                        onFocus={() => setShowCustomerSearch(true)}
                        onChange={(e) => {
                          setSearchTerm(e.target.value);
                          setShowCustomerSearch(true);
                          if (formData.customerName) setFormData({ ...formData, customerId: '', customerName: '' });
                        }}
                        className="w-full pl-10 pr-4 py-2 bg-white border border-blue-500/50 shadow-[0_0_0_1px_rgba(59,130,246,0.1)] outline-none focus:border-blue-500 font-medium text-sm transition-all"
                      />
                      {showCustomerSearch && (
                        <div className="absolute z-20 left-0 right-0 top-full mt-1 bg-white border border-high-ink/20 shadow-xl max-h-60 overflow-y-auto custom-scrollbar">
                          {filteredCustomers.length > 0 ? (
                            filteredCustomers.map(c => (
                              <button 
                                key={c.id} 
                                onClick={() => {
                                  setFormData({ ...formData, customerId: c.id, customerName: c.name });
                                  setSearchTerm(c.name);
                                  setShowCustomerSearch(false);
                                }}
                                className="w-full text-left px-4 py-2 text-xs font-bold uppercase hover:bg-blue-50 transition-colors border-b border-slate-50 last:border-0"
                              >
                                {c.name}
                              </button>
                            ))
                          ) : (
                            <div className="p-4 text-center text-[10px] font-bold text-slate-400 uppercase italic">No customers found</div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Amount */}
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Amount</label>
                    <div className="flex items-stretch bg-[#F3F4ED] border border-high-ink/20 shadow-inner">
                      <div className="px-4 flex items-center justify-center border-r border-high-ink/10 text-slate-600 font-bold">
                        $
                      </div>
                      <input 
                        type="number" 
                        step="0.001"
                        value={formData.amount}
                        onChange={(e) => setFormData({ ...formData, amount: Number(e.target.value) })}
                        className="flex-1 bg-transparent px-4 py-3 text-xl font-black mono outline-none"
                      />
                    </div>
                  </div>

                  {/* Narration */}
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Narration / Memo</label>
                    <textarea 
                      value={formData.narration}
                      onChange={(e) => setFormData({ ...formData, narration: e.target.value })}
                      placeholder="Payment remarks..."
                      className="w-full p-4 bg-white border border-high-ink/10 h-32 resize-none text-xs font-medium focus:border-blue-500 outline-none transition-all placeholder:italic placeholder:opacity-30"
                    />
                  </div>

                  <button 
                    onClick={handleConfirm}
                    disabled={loading}
                    className="w-full py-4 bg-blue-600 text-white font-black uppercase tracking-[0.1em] text-sm shadow-lg hover:bg-blue-700 active:scale-[0.98] transition-all disabled:opacity-50"
                  >
                    {loading ? 'Processing...' : 'Confirm Credit Note'}
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Right Side: Table */}
        <div className="flex-1 bg-white border border-high-ink/10 shadow-sm flex flex-col overflow-hidden">
          <div className="bg-[#334139] px-4 py-2 border-b border-high-ink/10 flex items-center justify-between">
            <h2 className="text-[10px] font-black uppercase tracking-widest text-white">Recent Vouchers</h2>
          </div>
          <div className="flex-1 overflow-auto custom-scrollbar">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-slate-50 z-10 border-b border-high-ink/10">
                <tr>
                  <th className="px-4 py-3 text-[10px] font-black uppercase tracking-widest text-slate-400">Date</th>
                  <th className="px-4 py-3 text-[10px] font-black uppercase tracking-widest text-slate-400 border-l border-high-ink/5">Note #</th>
                  <th className="px-4 py-3 text-[10px] font-black uppercase tracking-widest text-slate-400 border-l border-high-ink/5">Recipient Name</th>
                  <th className="px-4 py-3 text-[10px] font-black uppercase tracking-widest text-slate-400 border-l border-high-ink/5">Remarks</th>
                  <th className="px-4 py-3 text-[10px] font-black uppercase tracking-widest text-slate-400 border-l border-high-ink/5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {vouchers.length > 0 ? vouchers.map((v) => (
                  <tr 
                    key={v.id} 
                    className={cn(
                      "hover:bg-slate-50 transition-colors cursor-pointer",
                      selectedViewVoucher?.id === v.id && "bg-blue-50/50"
                    )}
                    onClick={() => setSelectedViewVoucher(v)}
                  >
                    <td className="px-4 py-3 text-[11px] font-medium text-slate-600">{v.date}</td>
                    <td className="px-4 py-3 text-[11px] font-black text-blue-600 border-l border-high-ink/5">{v.voucherNo}</td>
                    <td className="px-4 py-3 text-[11px] font-black uppercase tracking-tight border-l border-high-ink/5">{v.customerName}</td>
                    <td className="px-4 py-3 text-[11px] text-slate-400 italic border-l border-high-ink/5 max-w-[200px] truncate">{v.narration || '---'}</td>
                    <td className="px-4 py-3 text-[11px] font-bold mono text-right border-l border-high-ink/5">{formatCurrency(v.amount)}</td>
                  </tr>
                )) : (
                  <tr>
                    <td colSpan={5} className="px-4 py-20 text-center text-slate-300 font-bold uppercase italic text-[10px] tracking-widest">No recent vouchers on record</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="bg-slate-50 border-t border-high-ink/10 px-6 py-3 flex items-center justify-end gap-10">
            <div className="flex items-center gap-4">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Total Count:</span>
              <span className="text-sm font-black">{vouchers.length}</span>
            </div>
            <div className="flex items-center gap-4">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Gross Total:</span>
              <span className="text-sm font-black mono text-blue-700">
                {formatCurrency(vouchers.reduce((s, v) => s + v.amount, 0))}
              </span>
            </div>
          </div>
        </div>
      </div>
      
      {/* Click outside to close search */}
      {showCustomerSearch && (
        <div className="fixed inset-0 z-10" onClick={() => setShowCustomerSearch(false)} />
      )}

      {/* Find Modal */}
      <AnimatePresence>
        {showFindModal && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowFindModal(false)}
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ scale: 0.95, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 20 }}
              className="relative w-full max-w-2xl bg-[#DAD9D6] shadow-2xl overflow-hidden"
            >
              <div className="bg-slate-900 px-6 py-4 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Search className="text-blue-400" size={20} />
                  <h3 className="text-xs font-black uppercase tracking-[0.2em] text-white">Find Receipt Voucher</h3>
                </div>
                <button onClick={() => setShowFindModal(false)} className="text-white/50 hover:text-white">
                  <X size={20} />
                </button>
              </div>

              <div className="p-4 border-b border-high-ink/10 bg-white">
                <div className="relative">
                  <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                  <input 
                    autoFocus
                    type="text" 
                    placeholder="Search by Voucher Number or Customer Name..." 
                    value={findSearchTerm}
                    onChange={(e) => setFindSearchTerm(e.target.value)}
                    className="w-full pl-12 pr-4 py-4 bg-slate-50 border-none rounded text-sm font-bold uppercase outline-none focus:ring-2 ring-blue-500/20"
                  />
                </div>
              </div>

              <div className="max-h-[60vh] overflow-y-auto custom-scrollbar bg-white">
                {filteredVouchersForFind.length > 0 ? (
                  <div className="divide-y divide-slate-100">
                    {filteredVouchersForFind.map(v => (
                      <button 
                        key={v.id}
                        onClick={() => {
                          setSelectedViewVoucher(v);
                          setShowFindModal(false);
                          setFindSearchTerm('');
                        }}
                        className="w-full flex items-center justify-between px-6 py-4 hover:bg-blue-50 transition-colors group"
                      >
                        <div className="flex flex-col items-start gap-1">
                          <span className="text-xs font-black text-blue-600 mono">{v.voucherNo}</span>
                          <span className="text-[10px] font-black uppercase tracking-tight text-slate-800">{v.customerName}</span>
                        </div>
                        <div className="text-right">
                          <p className="text-[11px] font-black mono text-slate-900">{formatCurrency(v.amount)}</p>
                          <p className="text-[9px] font-bold text-slate-400 uppercase">{v.date}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="py-20 flex flex-col items-center justify-center gap-3 text-slate-300">
                    <Search size={48} strokeWidth={1} />
                    <span className="text-[10px] font-black uppercase tracking-widest italic">No vouchers match your search</span>
                  </div>
                )}
              </div>
              
              <div className="bg-slate-50 px-6 py-3 border-t border-high-ink/10 flex justify-between items-center">
                <span className="text-[10px] font-bold text-slate-400 uppercase">Found: {filteredVouchersForFind.length} Records</span>
                <button 
                  onClick={() => setShowFindModal(false)}
                  className="px-6 py-2 bg-slate-900 text-white text-[10px] font-black uppercase tracking-widest rounded"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

function ToolbarButton({ icon: Icon, label, disabled, active, onClick, small }: { icon: any, label: string, disabled?: boolean, active?: boolean, onClick?: () => void, small?: boolean }) {
  return (
    <button 
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex flex-col items-center justify-center min-w-[50px] p-1 gap-1 transition-all group",
        disabled ? "opacity-20 cursor-not-allowed" : "cursor-pointer hover:bg-slate-50",
        active && "bg-slate-50"
      )}
    >
      <div className={cn(
        "flex items-center justify-center rounded transition-all",
        active ? "text-blue-600 scale-110" : "text-slate-600 group-hover:scale-110",
        small ? "w-6 h-6 border" : "w-8 h-8"
      )}>
        <Icon size={small ? 14 : 18} />
      </div>
      {!small && <span className={cn("text-[9px] font-black uppercase tracking-tighter", active ? "text-blue-700" : "text-slate-400")}>{label}</span>}
    </button>
  );
}
