import React, { useState, useEffect } from 'react';
import { collection, onSnapshot, query, orderBy, doc, runTransaction, serverTimestamp } from '../lib/firebase';
import { db } from '../lib/firebase';
import { Search, Save, RotateCcw, Package, AlertTriangle, CheckCircle2, ListFilter, ClipboardList, History, Printer, Trash2, Edit2, FileText, X } from 'lucide-react';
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

interface CountEntry {
  itemId: string;
  name: string;
  code: string;
  systemQty: number;
  countedQty: number;
  variance: number;
}

interface PhysicalCountLog {
  id: string;
  date: string;
  entries: CountEntry[];
  totalAdjustments: number;
}

export function PhysicalCount() {
  const [items, setItems] = useState<Item[]>([]);
  const [logs, setLogs] = useState<PhysicalCountLog[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [searchTerm, setSearchTerm] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [view, setView] = useState<'count' | 'history'>('count');

  useEffect(() => {
    const q = query(collection(db, 'items'), orderBy('name'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Item));
      setItems(data);
    });

    const qLogs = query(collection(db, 'physical_counts'), orderBy('date', 'desc'));
    const unsubLogs = onSnapshot(qLogs, (snapshot) => {
      setLogs(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as PhysicalCountLog)));
    });

    return () => {
      unsubscribe();
      unsubLogs();
    };
  }, []);

  const handleQtyChange = (itemId: string, val: string) => {
    const num = parseFloat(val);
    setCounts(prev => ({
      ...prev,
      [itemId]: isNaN(num) ? 0 : num
    }));
  };

  const handleSubmit = async () => {
    setIsSubmitting(true);
    setShowConfirm(false);
    try {
      await runTransaction(db, async (transaction) => {
        const countEntries: CountEntry[] = [];
        
        for (const item of items) {
          const countedQty = counts[item.id];
          if (countedQty !== undefined && countedQty !== item.currentStock) {
            const itemRef = doc(db, 'items', item.id);
            transaction.update(itemRef, { currentStock: countedQty });
            
            countEntries.push({
              itemId: item.id,
              name: item.name,
              code: item.code,
              systemQty: item.currentStock,
              countedQty: countedQty,
              variance: countedQty - item.currentStock
            });
          }
        }

        if (countEntries.length > 0) {
          const logRef = doc(collection(db, 'physical_counts'));
          transaction.set(logRef, {
            date: new Date().toISOString(),
            timestamp: serverTimestamp(),
            entries: countEntries,
            totalAdjustments: countEntries.length
          });
        }
      });

      setSuccess(true);
      setTimeout(() => setSuccess(false), 3000);
      setCounts({});
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'stock_levels');
    } finally {
      setIsSubmitting(false);
    }
  };

  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleDeleteLog = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'physical_counts', id));
      setDeletingId(null);
    } catch (err) {
      alert("Failed to delete log");
    }
  };

  const handleEditLog = (log: PhysicalCountLog) => {
    const newCounts: Record<string, number> = {};
    log.entries.forEach(e => {
      newCounts[e.itemId] = e.countedQty;
    });
    setCounts(newCounts);
    setView('count');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const exportPDF = (log: PhysicalCountLog) => {
    const doc = new jsPDF();
    doc.setFontSize(22);
    doc.text("Physical Stock Count Report", 14, 20);
    doc.setFontSize(10);
    doc.text(`Reference: ${log.id}`, 14, 28);
    doc.text(`Date: ${new Date(log.date).toLocaleString()}`, 14, 34);

    const tableData = log.entries.map(e => [
      e.name,
      e.code,
      e.systemQty.toFixed(2),
      e.countedQty.toFixed(2),
      `${e.variance > 0 ? '+' : ''}${e.variance.toFixed(2)}`
    ]);

    autoTable(doc, {
      startY: 40,
      head: [['Item Name', 'Code', 'System Qty', 'Counted Qty', 'Variance']],
      body: tableData,
      theme: 'grid',
      headStyles: { fillColor: [15, 23, 42] }
    });

    doc.save(`Stock_Count_${log.id}.pdf`);
  };

  const filteredItems = items.filter(item => 
    item.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    item.code.toLowerCase().includes(searchTerm.toLowerCase()) ||
    item.barcode.includes(searchTerm)
  );

  const changedCount = Object.keys(counts).length;

  return (
    <div className="h-full flex flex-col p-8 bg-[#f8fafc]">
      <div className="flex justify-between items-start mb-8">
        <div>
          <div className="flex items-center gap-3 mb-1">
            <div className="p-2 bg-slate-900 text-white rounded-lg">
              <ClipboardList size={24} />
            </div>
            <h1 className="text-3xl font-black tracking-tighter uppercase italic text-slate-900">Physical Stock Count</h1>
          </div>
          <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest pl-12">Inventory Authentication & Verification</p>
        </div>
        
        <div className="flex gap-3">
          <button 
            onClick={() => setView(view === 'count' ? 'history' : 'count')}
            className={cn(
              "px-4 py-3 border-2 font-black text-[11px] uppercase tracking-widest flex items-center gap-2 transition-all cursor-pointer",
              view === 'history' ? "bg-slate-900 text-white border-slate-900" : "bg-white text-slate-600 border-slate-200 hover:border-slate-300"
            )}
          >
            {view === 'history' ? <X size={16} /> : <History size={16} />}
            {view === 'history' ? 'Close History' : 'View History'}
          </button>

          {view === 'count' && (
            <>
              <button 
                onClick={() => setCounts({})}
                disabled={changedCount === 0 || isSubmitting}
                className="px-4 py-3 bg-white border-2 border-slate-200 text-slate-400 text-[11px] font-black uppercase tracking-widest flex items-center gap-2 hover:border-slate-300 transition-all disabled:opacity-30 cursor-pointer"
              >
                <RotateCcw size={16} />
                Reset Form
              </button>
              
              {showConfirm ? (
                <div className="flex gap-2 animate-in fade-in slide-in-from-right-4 duration-300">
                  <button 
                    onClick={() => setShowConfirm(false)}
                    className="px-4 py-3 bg-slate-100 text-slate-600 text-[11px] font-black uppercase tracking-widest hover:bg-slate-200 transition-all cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button 
                    onClick={handleSubmit}
                    disabled={isSubmitting}
                    className="px-8 py-3 bg-red-600 text-white text-[11px] font-black uppercase tracking-widest flex items-center gap-2 hover:bg-red-700 transition-all shadow-xl shadow-red-900/10 cursor-pointer"
                  >
                    Confirm Commit
                  </button>
                </div>
              ) : (
                <button 
                  onClick={() => setShowConfirm(true)}
                  disabled={changedCount === 0 || isSubmitting}
                  className="px-8 py-3 bg-slate-900 text-white text-[11px] font-black uppercase tracking-widest flex items-center gap-2 hover:bg-slate-800 transition-all disabled:opacity-30 shadow-xl shadow-slate-900/10 cursor-pointer"
                >
                  {isSubmitting ? (
                    <div className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                  ) : <Save size={16} />}
                  Commit Stock Levels
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {view === 'count' ? (
        <>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8 shrink-0">
            <div className="bg-white p-6 border-2 border-slate-100 shadow-sm relative overflow-hidden group">
              <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:scale-110 transition-transform">
                <Package size={64} className="text-slate-900" />
              </div>
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Total SKU List</p>
              <p className="text-3xl font-black text-slate-900 tracking-tighter">{items.length}</p>
            </div>
            <div className="bg-white p-6 border-2 border-slate-100 shadow-sm">
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Items To Update</p>
              <p className="text-3xl font-black text-blue-600 tracking-tighter">{changedCount}</p>
            </div>
          </div>

          <div className="bg-white flex-1 border-2 border-slate-900 shadow-sm flex flex-col overflow-hidden uppercase">
            <div className="p-4 border-b-2 border-slate-100 bg-slate-50 flex items-center gap-4">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-300" size={18} />
                <input 
                  type="text" 
                  placeholder="SEARCH BY ITEM NAME, CODE OR BARCODE..." 
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-11 pr-4 py-3 bg-white border-2 border-slate-200 outline-none focus:border-slate-900 transition-all text-[11px] font-black uppercase tracking-wider"
                />
              </div>
              <div className="flex items-center gap-2 px-4 py-3 bg-slate-900 text-white text-[10px] font-black uppercase tracking-widest shadow-lg">
                <ListFilter size={14} />
                Live Stock Feed
              </div>
            </div>

            <div className="flex-1 overflow-auto">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-slate-50 z-10 shadow-sm">
                  <tr className="border-b-2 border-slate-100">
                    <th className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Asset Details</th>
                    <th className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest w-40">System Live</th>
                    <th className="px-6 py-4 text-[10px] font-black text-slate-900 uppercase tracking-widest w-48 font-black">Physical Actual</th>
                    <th className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest w-40">Variance</th>
                  </tr>
                </thead>
                <tbody className="divide-y-2 divide-slate-50">
                  {filteredItems.map((item) => {
                    const counted = counts[item.id] ?? item.currentStock;
                    const variance = counted - item.currentStock;
                    const isChanged = counts[item.id] !== undefined;

                    return (
                      <tr key={item.id} className={cn(
                        "group transition-colors",
                        isChanged ? "bg-blue-50/50" : "hover:bg-slate-50"
                      )}>
                        <td className="px-6 py-4">
                          <div className="flex flex-col">
                            <span className="text-sm font-black text-slate-100 group-hover:text-slate-900 uppercase transition-all" style={{ color: isChanged ? 'var(--slate-900)' : '' }}>{item.name}</span>
                            <div className="flex items-center gap-2 mt-1">
                              <span className="text-[10px] font-black text-slate-400 mono tracking-tighter">ITEMREF: {item.code}</span>
                              <span className="text-[10px] text-slate-300 font-black">|</span>
                              <span className="text-[10px] font-black text-slate-400 mono">UNIT: {item.unit}</span>
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <span className="text-base font-black text-slate-400 tabular-nums">{item.currentStock.toFixed(2)}</span>
                        </td>
                        <td className="px-6 py-4">
                          <div className="relative">
                            <input 
                              type="number"
                              step="0.01"
                              placeholder={item.currentStock.toString()}
                              value={counts[item.id] ?? ''}
                              onChange={(e) => handleQtyChange(item.id, e.target.value)}
                              className={cn(
                                "w-full px-4 py-2 border-2 outline-none font-black text-[18px] transition-all tabular-nums",
                                isChanged ? "border-slate-900 bg-white text-slate-900 shadow-md" : "border-slate-100 bg-slate-50/50 text-slate-300 group-hover:bg-white transition-all"
                              )}
                            />
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          {variance !== 0 ? (
                            <div className={cn(
                              "flex items-center gap-1.5 text-xs font-black uppercase tracking-tight",
                              variance > 0 ? "text-green-600" : "text-red-600"
                            )}>
                              {variance > 0 ? '+' : ''}{variance.toFixed(2)}
                              <AlertTriangle size={12} className="opacity-50" />
                            </div>
                          ) : (
                            <span className="text-[10px] font-black text-slate-200 uppercase tracking-[0.2em]">MATCHED</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <div className="bg-white flex-1 border-2 border-slate-200 shadow-sm flex flex-col overflow-hidden animate-in fade-in duration-500">
          <div className="p-6 border-b-2 border-slate-50 flex items-center justify-between shrink-0 bg-slate-50">
            <h2 className="text-[14px] font-black uppercase tracking-widest text-slate-900 flex items-center gap-2">
              <History size={18} />
              Session Audit History
            </h2>
          </div>

          <div className="flex-1 overflow-auto">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-white z-10 border-b border-slate-100 shadow-sm">
                <tr className="bg-slate-50">
                  <th className="px-6 py-4 text-[9px] font-black text-slate-400 uppercase tracking-widest">Entry Ref / Date</th>
                  <th className="px-6 py-4 text-[9px] font-black text-slate-400 uppercase tracking-widest">Modified SKU Count</th>
                  <th className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {logs.map(log => (
                  <tr key={log.id} className="hover:bg-slate-50 transition-colors group">
                    <td className="px-6 py-5">
                      <p className="text-[11px] font-black text-slate-900 uppercase mono">{log.id.slice(0, 8)}</p>
                      <p className="text-[10px] font-bold text-slate-400 mt-1 uppercase italic tracking-tighter">
                        {new Date(log.date).toLocaleDateString(undefined, {
                          weekday: 'short',
                          year: 'numeric',
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit'
                        })}
                      </p>
                    </td>
                    <td className="px-6 py-5">
                      <div className="flex items-center gap-3">
                        <span className="px-3 py-1 bg-slate-900 text-white text-xs font-black rounded-sm">{log.totalAdjustments} Items</span>
                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Affected in this cycle</span>
                      </div>
                    </td>
                      <td className="px-6 py-5 text-right whitespace-nowrap">
                        <div className="flex justify-end gap-2 transition-all">
                          {deletingId === log.id ? (
                            <div className="flex bg-red-600 rounded-sm overflow-hidden animate-in fade-in zoom-in-95 duration-200">
                              <button 
                                onClick={() => handleDeleteLog(log.id)}
                                className="px-4 py-3 text-[9px] font-black text-white uppercase hover:bg-black/10 transition-all"
                              >
                                Delete Session
                              </button>
                              <button 
                                onClick={() => setDeletingId(null)}
                                className="px-4 py-3 text-[9px] font-black text-white/50 uppercase hover:bg-black/10 transition-all border-l border-white/10"
                              >
                                <X size={12} />
                              </button>
                            </div>
                          ) : (
                            <>
                              <button 
                                onClick={() => exportPDF(log)}
                                className="p-3 bg-white border-2 border-slate-100 text-slate-400 hover:text-slate-900 hover:border-slate-900 transition-all rounded-sm shadow-sm"
                                title="Print Stock Report"
                              >
                                <Printer size={16} />
                              </button>
                              <button 
                                onClick={() => handleEditLog(log)}
                                className="p-3 bg-white border-2 border-slate-100 text-slate-400 hover:text-blue-600 hover:border-blue-600 transition-all rounded-sm shadow-sm"
                                title="Continue / Edit"
                              >
                                <Edit2 size={16} />
                              </button>
                              <button 
                                onClick={() => setDeletingId(log.id)}
                                className="p-3 bg-white border-2 border-slate-100 text-slate-400 hover:text-red-600 hover:border-red-600 transition-all rounded-sm shadow-sm"
                                title="Purge Log"
                              >
                                <Trash2 size={16} />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                  </tr>
                ))}
                {logs.length === 0 && (
                  <tr>
                    <td colSpan={3} className="px-6 py-20 text-center">
                      <History size={48} className="mx-auto text-slate-100 mb-4" />
                      <p className="text-[10px] font-black text-slate-300 uppercase tracking-[0.2em] italic">No historical stock counts found</p>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <AnimatePresence>
        {success && (
          <motion.div 
            initial={{ opacity: 0, y: 50 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 50 }}
            className="fixed bottom-12 right-12 bg-green-600 text-white px-8 py-4 rounded-xl shadow-2xl shadow-green-900/20 flex items-center gap-4 z-50 border-2 border-white/20"
          >
            <div className="p-2 bg-white/20 rounded-lg">
              <CheckCircle2 size={24} />
            </div>
            <div>
              <p className="text-sm font-black uppercase tracking-widest">Update Succeeded</p>
              <p className="text-[10px] font-medium opacity-80 uppercase tracking-tighter">Inventory records synchronized with physical count</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
