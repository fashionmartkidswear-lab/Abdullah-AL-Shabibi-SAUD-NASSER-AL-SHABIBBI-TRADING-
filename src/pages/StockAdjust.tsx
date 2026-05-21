import React, { useState, useEffect } from 'react';
import { collection, onSnapshot, query, orderBy, doc, runTransaction, serverTimestamp } from '../lib/firebase';
import { db } from '../lib/firebase';
import { Search, Save, Package, AlertCircle, Plus, Minus, CheckCircle2, History, Trash2, Printer, Edit2, FileText, X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { formatCurrency, cn, handleFirestoreError, OperationType } from '../lib/utils';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { deleteDoc } from '../lib/firebase';

interface Item {
  id: string;
  name: string;
  code: string;
  barcode: string;
  currentStock: number;
  unit: string;
}

interface AdjustmentLog {
  id: string;
  date: string;
  itemName: string;
  itemCode: string;
  qty: number;
  type: 'increase' | 'decrease';
  reason: string;
  user?: string;
}

export function StockAdjust() {
  const [items, setItems] = useState<Item[]>([]);
  const [logs, setLogs] = useState<AdjustmentLog[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  
  const [selectedItem, setSelectedItem] = useState<Item | null>(null);
  const [adjustment, setAdjustment] = useState({
    qty: 0,
    type: 'decrease' as 'increase' | 'decrease',
    reason: 'Damaged Goods'
  });
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  useEffect(() => {
    const qI = query(collection(db, 'items'), orderBy('name'));
    const unsubI = onSnapshot(qI, (snapshot) => {
      setItems(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Item)));
    });

    const qL = query(collection(db, 'stock_adjustments'), orderBy('date', 'desc'));
    const unsubL = onSnapshot(qL, (snapshot) => {
      setLogs(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as AdjustmentLog)).slice(0, 50));
    });

    return () => {
      unsubI();
      unsubL();
    };
  }, []);

  const filteredItems = items.filter(item => 
    item.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    item.code.toLowerCase().includes(searchTerm.toLowerCase()) ||
    item.barcode.includes(searchTerm)
  ).slice(0, 10);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!searchTerm || selectedItem) return;

    if (e.key === 'ArrowDown') {
      setHighlightedIndex(prev => Math.min(prev + 1, filteredItems.length - 1));
    } else if (e.key === 'ArrowUp') {
      setHighlightedIndex(prev => Math.max(prev - 1, 0));
    } else if (e.key === 'Enter') {
      if (filteredItems[highlightedIndex]) {
        e.preventDefault();
        setSelectedItem(filteredItems[highlightedIndex]);
        setSearchTerm(filteredItems[highlightedIndex].name);
      }
    }
  };

  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleDeleteLog = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'stock_adjustments', id));
      setDeletingId(null);
    } catch (error) {
      console.error("Error deleting log:", error);
      alert("Failed to delete log");
    }
  };

  const handleEditLog = (log: AdjustmentLog) => {
    const item = items.find(i => i.id === (log as any).itemId || i.code === log.itemCode);
    if (item) {
      setSelectedItem(item);
      setSearchTerm(item.name);
      setAdjustment({
        qty: log.qty,
        type: log.type,
        reason: log.reason
      });
      // Scroll to form
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      alert("Asset not found for this log entry");
    }
  };

  const exportToPDF = () => {
    const doc = new jsPDF();
    
    doc.setFontSize(22);
    doc.text("Stock Adjustment Report", 14, 20);
    doc.setFontSize(10);
    doc.text(`Generated on: ${new Date().toLocaleString()}`, 14, 28);

    const tableData = logs.map(log => [
      new Date(log.date).toLocaleDateString(),
      log.itemName,
      log.itemCode,
      `${log.type === 'increase' ? '+' : '-'}${log.qty.toFixed(2)}`,
      log.reason
    ]);

    autoTable(doc, {
      startY: 35,
      head: [['Date', 'Item Name', 'Code', 'Qty', 'Reason']],
      body: tableData,
      theme: 'grid',
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255] },
    });

    doc.save(`Stock_Adjustments_${new Date().getTime()}.pdf`);
  };

  const exportSinglePDF = (log: AdjustmentLog) => {
    const doc = new jsPDF();
    
    doc.setFontSize(22);
    doc.text("Inventory Adjustment Voucher", 14, 20);
    
    doc.setFontSize(12);
    doc.text(`Reference: ${log.id}`, 14, 35);
    doc.text(`Date: ${new Date(log.date).toLocaleString()}`, 14, 42);
    
    autoTable(doc, {
      startY: 50,
      head: [['Field', 'Value']],
      body: [
        ['Item Name', log.itemName],
        ['Item Code', log.itemCode],
        ['Adjustment Type', log.type.toUpperCase()],
        ['Quantity', log.qty.toFixed(2)],
        ['Reason', log.reason],
        ['Current System Note', 'Manual Audit Correction']
      ],
      theme: 'plain',
      columnStyles: { 0: { fontStyle: 'bold', cellWidth: 40 } }
    });

    doc.save(`Adjustment_${log.id}.pdf`);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem || adjustment.qty <= 0) return;

    setIsSubmitting(true);
    try {
      await runTransaction(db, async (transaction) => {
        const itemRef = doc(db, 'items', selectedItem.id);
        const itemDoc = await transaction.get(itemRef);
        if (!itemDoc.exists()) throw new Error("Item not found");

        const currentStock = itemDoc.data().currentStock || 0;
        const newStock = adjustment.type === 'increase' 
          ? currentStock + adjustment.qty 
          : currentStock - adjustment.qty;

        if (newStock < 0) {
          throw new Error("Resulting stock cannot be negative");
        }

        transaction.update(itemRef, { currentStock: newStock });

        const logRef = doc(collection(db, 'stock_adjustments'));
        transaction.set(logRef, {
          date: new Date().toISOString(),
          timestamp: serverTimestamp(),
          itemId: selectedItem.id,
          itemName: selectedItem.name,
          itemCode: selectedItem.code,
          qty: adjustment.qty,
          type: adjustment.type,
          reason: adjustment.reason,
          previousStock: currentStock,
          newStock: newStock
        });
      });

      setSuccess(true);
      setTimeout(() => setSuccess(false), 3000);
      setSelectedItem(null);
      setSearchTerm('');
      setAdjustment({ qty: 0, type: 'decrease', reason: 'Damaged Goods' });
    } catch (error: any) {
      alert(error.message || "Failed to update stock");
      handleFirestoreError(error, OperationType.UPDATE, 'stock_levels');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="h-full flex flex-col p-8 bg-[#f8fafc] overflow-auto">
      <div className="mb-8 shrink-0">
        <div className="flex items-center gap-3 mb-1">
          <div className="p-2 bg-slate-900 text-white rounded-lg">
            <AlertCircle size={24} />
          </div>
          <h1 className="text-3xl font-black tracking-tighter uppercase italic text-slate-900">Manual Stock Adjustment</h1>
        </div>
        <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest pl-12">Discrepancy Corrections & Inventory Maintenance</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 flex-1 min-h-0">
        {/* Left: Adjustment Form */}
        <div className="lg:col-span-5 space-y-6 flex flex-col">
          <div className="bg-white border-2 border-slate-900 shadow-[8px_8px_0px_0px_rgba(15,23,42,1)] p-8 flex flex-col shrink-0">
            <h2 className="text-[14px] font-black uppercase tracking-widest text-slate-900 mb-6 flex items-center gap-2">
              <Package size={18} />
              New Adjustment Record
            </h2>

            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="space-y-4">
                <div className="relative">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 block">1. Select Asset for Correction</label>
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-300" size={16} />
                    <input 
                      type="text" 
                      placeholder="SEARCH BY NAME OR CODE..."
                      value={searchTerm}
                      onKeyDown={handleKeyDown}
                      onChange={(e) => {
                        setSearchTerm(e.target.value);
                        setHighlightedIndex(0);
                        if (selectedItem) setSelectedItem(null);
                      }}
                      className="w-full pl-10 pr-4 py-3 bg-slate-50 border-2 border-slate-100 outline-none focus:border-slate-900 focus:bg-white transition-all text-[11px] font-black uppercase"
                    />
                  </div>
                  
                  {searchTerm && !selectedItem && (
                    <div className="absolute z-20 top-full left-0 right-0 mt-1 bg-white border-2 border-slate-900 max-h-[300px] overflow-auto shadow-2xl">
                      {filteredItems.map((item, idx) => (
                        <button 
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setSelectedItem(item);
                            setSearchTerm(item.name);
                          }}
                          onMouseEnter={() => setHighlightedIndex(idx)}
                          className={cn(
                            "w-full p-4 border-b border-slate-100 text-left transition-colors flex justify-between items-center group",
                            highlightedIndex === idx ? "bg-slate-900 text-white" : "hover:bg-slate-50"
                          )}
                        >
                          <div>
                            <p className={cn("text-[11px] font-black uppercase", highlightedIndex === idx ? "text-white" : "text-slate-900")}>{item.name}</p>
                            <p className={cn("text-[10px] font-black mono", highlightedIndex === idx ? "text-slate-400" : "text-slate-400")}>{item.code}</p>
                          </div>
                          <div className="text-right">
                            <p className={cn("text-[11px] font-black", highlightedIndex === idx ? "text-white" : "text-slate-900")}>{item.currentStock.toFixed(2)}</p>
                            <p className={cn("text-[8px] font-black uppercase", highlightedIndex === idx ? "text-slate-400" : "text-slate-400")}>{item.unit}</p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {selectedItem && (
                  <motion.div 
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="p-4 bg-slate-900 text-white rounded-sm"
                  >
                    <div className="flex justify-between items-end">
                      <div>
                        <p className="text-[9px] font-black opacity-40 uppercase tracking-widest mb-1">Authenticated Asset</p>
                        <p className="text-sm font-black uppercase italic tracking-tighter">{selectedItem.name}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-[8px] font-black opacity-40 uppercase mb-1">System Live Stock</p>
                        <p className="text-[18px] font-black tabular-nums leading-none tracking-tighter">{selectedItem.currentStock.toFixed(2)}</p>
                      </div>
                    </div>
                  </motion.div>
                )}

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 block">2. Correction Type</label>
                    <div className="flex border-2 border-slate-100 rounded-sm overflow-hidden">
                      <button 
                        type="button"
                        onClick={() => setAdjustment({...adjustment, type: 'decrease'})}
                        className={cn(
                          "flex-1 py-3 flex items-center justify-center gap-2 text-[10px] font-black uppercase transition-all",
                          adjustment.type === 'decrease' ? "bg-red-600 text-white" : "bg-white text-slate-400 hover:bg-slate-50"
                        )}
                      >
                        <Minus size={14} />
                        Decrease
                      </button>
                      <button 
                        type="button"
                        onClick={() => setAdjustment({...adjustment, type: 'increase'})}
                        className={cn(
                          "flex-1 py-3 flex items-center justify-center gap-2 text-[10px] font-black uppercase transition-all",
                          adjustment.type === 'increase' ? "bg-green-600 text-white" : "bg-white text-slate-400 hover:bg-slate-50"
                        )}
                      >
                        <Plus size={14} />
                        Increase
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 block">3. Adjusting Qty</label>
                    <input 
                      type="number" 
                      step="0.01"
                      placeholder="0.00"
                      value={adjustment.qty || ''}
                      onChange={(e) => setAdjustment({...adjustment, qty: parseFloat(e.target.value) || 0})}
                      className="w-full p-3 bg-slate-50 border-2 border-slate-100 outline-none focus:border-slate-900 transition-all font-black text-lg tabular-nums"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 block">4. Audit Reason / Annotation</label>
                  <select 
                    value={adjustment.reason}
                    onChange={(e) => setAdjustment({...adjustment, reason: e.target.value})}
                    className="w-full p-4 bg-slate-50 border-2 border-slate-100 text-[11px] font-black uppercase tracking-widest outline-none focus:border-slate-900 transition-all cursor-pointer"
                  >
                    <option value="Damaged Goods">Damaged Goods / Expiring</option>
                    <option value="Stock Theft / Loss">Inventory Loss / Theft</option>
                    <option value="Internal Consumption">Internal Distribution / Consumption</option>
                    <option value="Data Correction">Data Correction / Entry Error</option>
                    <option value="Sample / Gift">Promotion / Sales Sample</option>
                    <option value="Other">Miscellaneous Adjustment</option>
                  </select>
                </div>
              </div>

              <div className="pt-6">
                <button 
                  type="submit"
                  disabled={!selectedItem || adjustment.qty <= 0 || isSubmitting}
                  className="w-full py-4 bg-slate-900 text-white text-[12px] font-black uppercase tracking-widest flex items-center justify-center gap-3 hover:bg-slate-800 transition-all disabled:opacity-30 cursor-pointer shadow-lg active:scale-95"
                >
                  {isSubmitting ? (
                    <div className="w-5 h-5 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                  ) : <Save size={18} />}
                  Execute Adjustment Request
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* Right: History Log */}
        <div className="lg:col-span-7 flex flex-col space-y-6 min-h-0">
          <div className="bg-white border-2 border-slate-100 flex-1 flex flex-col shadow-sm min-h-0">
            <div className="p-6 border-b-2 border-slate-50 flex items-center justify-between shrink-0">
              <h2 className="text-[14px] font-black uppercase tracking-widest text-slate-900 flex items-center gap-2">
                <History size={18} />
                Recent Audit Trail
              </h2>
              <button 
                onClick={exportToPDF}
                disabled={logs.length === 0}
                className="flex items-center gap-2 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 text-[9px] font-black uppercase transition-all rounded-sm disabled:opacity-30"
              >
                <FileText size={14} />
                Export history
              </button>
            </div>

            <div className="flex-1 overflow-auto">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-slate-50 z-10 shadow-sm">
                  <tr className="border-b border-slate-100">
                    <th className="px-6 py-4 text-[9px] font-black text-slate-400 uppercase tracking-widest">Entry Date</th>
                    <th className="px-6 py-4 text-[9px] font-black text-slate-400 uppercase tracking-widest">Asset Details</th>
                    <th className="px-6 py-4 text-[9px] font-black text-slate-400 uppercase tracking-widest">Delta</th>
                    <th className="px-6 py-4 text-[9px] font-black text-slate-400 uppercase tracking-widest">Type / Reason</th>
                    <th className="px-6 py-4 text-[9px] font-black text-slate-400 uppercase tracking-widest text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {logs.map(log => (
                    <tr key={log.id} className="hover:bg-slate-50 transition-colors group">
                      <td className="px-6 py-5 whitespace-nowrap">
                        <p className="text-[11px] font-black text-slate-900">{new Date(log.date).toLocaleDateString()}</p>
                        <p className="text-[9px] font-bold text-slate-400 mt-0.5">{new Date(log.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
                      </td>
                      <td className="px-6 py-5">
                        <p className="text-[11px] font-black text-slate-900 uppercase truncate max-w-[200px]">{log.itemName}</p>
                        <p className="text-[9px] font-bold text-slate-400 mono mt-0.5">{log.itemCode}</p>
                      </td>
                      <td className="px-6 py-5">
                        <p className={cn(
                          "text-[13px] font-black tabular-nums font-mono leading-none",
                          log.type === 'increase' ? "text-green-600" : "text-red-600"
                        )}>
                          {log.type === 'increase' ? '+' : '-'}{log.qty.toFixed(2)}
                        </p>
                      </td>
                      <td className="px-6 py-5">
                        <div className="flex flex-col">
                          <span className={cn(
                            "text-[8px] font-black uppercase px-1.5 py-0.5 rounded-sm inline-block w-fit mb-1 shadow-sm",
                            log.type === 'increase' ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"
                          )}>
                            {log.type}
                          </span>
                          <span className="text-[10px] font-bold text-slate-500 uppercase italic opacity-70 tracking-tight">{log.reason}</span>
                        </div>
                      </td>
                      <td className="px-6 py-5 text-right whitespace-nowrap">
                        <div className="flex justify-end gap-2 transition-all">
                          {deletingId === log.id ? (
                            <div className="flex bg-red-600 rounded-sm overflow-hidden animate-in fade-in zoom-in-95 duration-200">
                              <button 
                                onClick={() => handleDeleteLog(log.id)}
                                className="px-3 py-2 text-[8px] font-black text-white uppercase hover:bg-black/10 transition-all"
                              >
                                Confirm Delete
                              </button>
                              <button 
                                onClick={() => setDeletingId(null)}
                                className="px-3 py-2 text-[8px] font-black text-white/50 uppercase hover:bg-black/10 transition-all border-l border-white/10"
                              >
                                <X size={10} />
                              </button>
                            </div>
                          ) : (
                            <>
                              <button 
                                onClick={() => exportSinglePDF(log)}
                                className="p-2 bg-white border border-slate-200 text-slate-400 hover:text-slate-900 hover:border-slate-900 rounded-sm transition-all shadow-sm"
                                title="Print Voucher"
                              >
                                <Printer size={12} />
                              </button>
                              <button 
                                onClick={() => handleEditLog(log)}
                                className="p-2 bg-white border border-slate-200 text-slate-400 hover:text-blue-600 hover:border-blue-600 rounded-sm transition-all shadow-sm"
                                title="Edit / Copy"
                              >
                                <Edit2 size={12} />
                              </button>
                              <button 
                                onClick={() => setDeletingId(log.id)}
                                className="p-2 bg-white border border-slate-200 text-slate-400 hover:text-red-600 hover:border-red-600 rounded-sm transition-all shadow-sm"
                                title="Delete Log"
                              >
                                <Trash2 size={12} />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {logs.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-6 py-20 text-center">
                        <p className="text-[10px] font-black text-slate-300 uppercase tracking-[0.2em] italic">No adjustment logs found in current cycle</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {success && (
          <motion.div 
            initial={{ opacity: 0, y: 50 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 50 }}
            className="fixed bottom-12 right-12 bg-slate-900 text-white px-8 py-5 rounded-sm shadow-2xl shadow-slate-900/40 flex items-center gap-5 z-50 border-l-4 border-l-green-500"
          >
            <div className="p-2 bg-green-500/10 text-green-500 rounded-lg">
              <CheckCircle2 size={24} />
            </div>
            <div>
              <p className="text-sm font-black uppercase tracking-widest leading-none mb-1">Adjustment Verified</p>
              <p className="text-[9px] font-bold opacity-60 uppercase tracking-tighter">Asset valuation and stock levels have been re-calibrated</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
