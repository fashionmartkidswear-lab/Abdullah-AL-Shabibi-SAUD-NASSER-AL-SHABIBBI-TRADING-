import React, { useState, useEffect } from 'react';
import { collection, onSnapshot, addDoc, updateDoc, deleteDoc, doc, query, orderBy, limit } from '../lib/firebase';
import { db } from '../lib/firebase';
import { Search, Plus, Edit2, Trash2, X, Receipt, Calendar, CreditCard, Wallet } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { formatCurrency, cn, handleFirestoreError, OperationType, formatDateTime } from '../lib/utils';

interface Expense {
  id: string;
  description: string;
  amount: number;
  category: string;
  date: string;
  paymentMethod: string;
  notes?: string;
}

export function ExpenseLog() {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [formData, setFormData] = useState({
    description: '',
    amount: 0,
    category: 'General',
    date: new Date().toISOString().split('T')[0],
    paymentMethod: 'Cash',
    notes: ''
  });

  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  useEffect(() => {
    const q = query(collection(db, 'expenses'), orderBy('date', 'desc'), limit(500));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Expense));
      setExpenses(data);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'expenses');
    });
    return () => unsubscribe();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingExpense) {
        await updateDoc(doc(db, 'expenses', editingExpense.id), {
          ...formData,
          updatedAt: new Date().toISOString()
        });
      } else {
        await addDoc(collection(db, 'expenses'), {
          ...formData,
          createdAt: new Date().toISOString()
        });
      }
      closeModal();
    } catch (error) {
      handleFirestoreError(error, editingExpense ? OperationType.UPDATE : OperationType.CREATE, 'expenses');
    }
  };

  const openModal = (expense?: Expense) => {
    if (expense) {
      setEditingExpense(expense);
      setFormData({
        description: expense.description,
        amount: expense.amount,
        category: expense.category,
        date: expense.date,
        paymentMethod: expense.paymentMethod,
        notes: expense.notes || ''
      });
    } else {
      setEditingExpense(null);
      setFormData({
        description: '',
        amount: 0,
        category: 'General',
        date: new Date().toISOString().split('T')[0],
        paymentMethod: 'Cash',
        notes: ''
      });
    }
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingExpense(null);
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'expenses', id));
      setDeleteConfirmId(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `expenses/${id}`);
    }
  };

  const filteredExpenses = expenses.filter(e => 
    e.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
    e.category.toLowerCase().includes(searchTerm.toLowerCase()) ||
    e.paymentMethod.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const totalExpenses = filteredExpenses.reduce((sum, e) => sum + e.amount, 0);

  return (
    <div className="h-full flex flex-col p-6 overflow-hidden">
      <div className="flex justify-between items-end mb-8 shrink-0">
        <div>
          <h1 className="text-[20px] font-bold tracking-tighter uppercase italic serif-italic">Operational Expense Log</h1>
          <p className="text-[8px] font-bold opacity-40 uppercase tracking-widest mt-1">Cash Outflow & Overhead Management Node</p>
        </div>
        <button 
          onClick={() => openModal()}
          className="flex items-center gap-2 bg-high-ink text-high-bg px-5 py-3 border-2 border-high-ink text-[11px] font-bold uppercase tracking-widest hover:invert transition-all cursor-pointer shadow-lg"
        >
          <Plus size={16} />
          Log New Expense [+]
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6 shrink-0">
        <div className="bg-high-sidebar p-6 border-2 border-high-ink">
          <p className="text-[10px] font-bold opacity-40 uppercase tracking-widest mb-1">Total Period Expense</p>
          <p className="text-3xl font-bold text-red-700 mono">{formatCurrency(totalExpenses)}</p>
          <p className="mt-1 text-[9px] font-bold opacity-30 italic">SUMMATED_LOG_VALUE</p>
        </div>
        <div className="bg-high-sidebar p-6 border-2 border-high-ink">
          <p className="text-[10px] font-bold opacity-40 uppercase tracking-widest mb-1">Log Count</p>
          <p className="text-3xl font-bold text-high-ink mono">{filteredExpenses.length}</p>
          <p className="mt-1 text-[9px] font-bold opacity-30 italic">TOTAL_TRANSACTIONS</p>
        </div>
        <div className="bg-high-sidebar p-6 border-2 border-high-ink">
          <p className="text-[10px] font-bold opacity-40 uppercase tracking-widest mb-1">Avg Expense</p>
          <p className="text-3xl font-bold text-blue-700 mono">{formatCurrency(filteredExpenses.length ? totalExpenses / filteredExpenses.length : 0)}</p>
          <p className="mt-1 text-[9px] font-bold opacity-30 italic">MEAN_OUTFLOW_MAGNITUDE</p>
        </div>
      </div>

      <div className="bg-high-bg border-2 border-high-ink flex-1 flex flex-col overflow-hidden">
        <div className="h-12 border-b border-high-ink flex items-center gap-0 bg-high-sidebar shrink-0">
          <div className="relative h-full flex-1">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 opacity-30" size={14} />
            <input 
              type="text" 
              placeholder="Query Log by Description, Category, Method..." 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full h-full pl-10 pr-4 bg-transparent text-xs font-bold focus:outline-none focus:bg-white/50 transition-all uppercase tracking-tight"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-high-pane">
              <tr className="border-b border-high-ink">
                <th className="px-6 py-3 text-[10px] font-bold uppercase tracking-widest opacity-60">Timestamp</th>
                <th className="px-6 py-3 text-[10px] font-bold uppercase tracking-widest opacity-60">Expense Descriptor</th>
                <th className="px-6 py-3 text-[10px] font-bold uppercase tracking-widest opacity-60">Category</th>
                <th className="px-6 py-3 text-[10px] font-bold uppercase tracking-widest opacity-60">Method</th>
                <th className="px-6 py-3 text-[10px] font-bold uppercase tracking-widest opacity-60 text-right">Magnitude</th>
                <th className="px-6 py-3 text-[10px] font-bold uppercase tracking-widest opacity-60 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-high-line">
              {filteredExpenses.map((expense) => (
                <tr key={expense.id} className="hover:bg-black/5 transition-colors group">
                  <td className="px-6 py-4 mono text-xs font-bold opacity-60">
                    {expense.date}
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex flex-col">
                      <span className="text-xs font-bold uppercase tracking-tighter">{expense.description}</span>
                      {expense.notes && (
                        <span className="text-[9px] opacity-40 italic">{expense.notes}</span>
                      )}
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <span className="bg-slate-200 text-slate-700 px-2 py-0.5 rounded text-[9px] font-black uppercase tracking-widest">
                      {expense.category}
                    </span>
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-1.5 opacity-60">
                      {expense.paymentMethod === 'Bank' ? <CreditCard size={12} /> : <Wallet size={12} />}
                      <span className="text-[10px] font-bold uppercase">{expense.paymentMethod}</span>
                    </div>
                  </td>
                  <td className="px-6 py-4 text-right">
                    <span className="mono text-sm font-bold text-red-700">
                      {formatCurrency(expense.amount)}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-right">
                    <div className="flex justify-end gap-1">
                      {deleteConfirmId === expense.id ? (
                        <div className="flex items-center gap-1 bg-red-50 p-1 border border-red-200">
                          <button 
                            onClick={() => handleDelete(expense.id)}
                            className="bg-red-700 text-white px-2 py-1 hover:bg-red-800 transition-all cursor-pointer text-[9px] font-bold uppercase"
                          >
                            CONFIRM
                          </button>
                          <button 
                            onClick={() => setDeleteConfirmId(null)}
                            className="bg-slate-200 text-slate-800 px-2 py-1 hover:bg-slate-300 transition-all cursor-pointer text-[9px] font-bold uppercase"
                          >
                            X
                          </button>
                        </div>
                      ) : (
                        <>
                          <button 
                            onClick={() => openModal(expense)}
                            className="bg-high-ink text-high-bg p-1.5 hover:invert transition-all cursor-pointer"
                          >
                            <Edit2 size={12} />
                          </button>
                          <button 
                            onClick={() => setDeleteConfirmId(expense.id)}
                            className="bg-red-700 text-white p-1.5 hover:bg-red-600 transition-all cursor-pointer"
                          >
                            <Trash2 size={12} />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {filteredExpenses.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-6 py-20 text-center">
                    <div className="flex flex-col items-center justify-center opacity-10 gap-4">
                      <Receipt size={48} strokeWidth={1} />
                      <p className="mono text-[10px] font-bold uppercase tracking-widest">Expense log empty for current filter</p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-0">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={closeModal}
              className="absolute inset-0 bg-high-ink/40 backdrop-blur-[2px]"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative w-full max-w-md bg-high-sidebar border-2 border-high-ink shadow-[20px_20px_0_0_rgba(20,20,20,0.1)]"
            >
              <div className="bg-high-ink p-4 flex justify-between items-center text-high-bg">
                <h2 className="text-lg font-bold uppercase italic serif-italic">
                  {editingExpense ? 'Modify Log Entry' : 'Log New Outflow'}
                </h2>
                <button onClick={closeModal} className="cursor-pointer hover:rotate-90 transition-transform">
                  <X size={20} strokeWidth={3} />
                </button>
              </div>

              <form onSubmit={handleSubmit} className="p-6 space-y-4">
                <div>
                  <label className="text-[10px] font-bold opacity-40 uppercase tracking-widest mb-1 block">Description</label>
                  <input 
                    type="text" 
                    required
                    value={formData.description}
                    onChange={(e) => setFormData({...formData, description: e.target.value})}
                    className="w-full px-3 py-2.5 bg-white/50 border border-high-ink text-sm font-bold uppercase focus:bg-white focus:outline-none"
                    placeholder="EXPENSE_DESCRIPTION"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-[10px] font-bold opacity-40 uppercase tracking-widest mb-1 block">Amount (OMR)</label>
                    <input 
                      type="number" 
                      step="0.001"
                      required
                      value={formData.amount}
                      onChange={(e) => setFormData({...formData, amount: Number(e.target.value)})}
                      className="w-full px-3 py-2.5 bg-white/50 border border-high-ink text-sm mono font-bold focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold opacity-40 uppercase tracking-widest mb-1 block">Date</label>
                    <input 
                      type="date" 
                      required
                      value={formData.date}
                      onChange={(e) => setFormData({...formData, date: e.target.value})}
                      className="w-full px-3 py-2.5 bg-white/50 border border-high-ink text-sm mono font-bold focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-[10px] font-bold opacity-40 uppercase tracking-widest mb-1 block">Category</label>
                    <select 
                      value={formData.category}
                      onChange={(e) => setFormData({...formData, category: e.target.value})}
                      className="w-full px-3 py-2.5 bg-white/50 border border-high-ink text-[11px] font-bold uppercase focus:bg-white focus:outline-none"
                    >
                      <option>General</option>
                      <option>Rent</option>
                      <option>Utilities</option>
                      <option>Salaries</option>
                      <option>Logistics</option>
                      <option>Marketing</option>
                      <option>Supplies</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold opacity-40 uppercase tracking-widest mb-1 block">Method</label>
                    <select 
                      value={formData.paymentMethod}
                      onChange={(e) => setFormData({...formData, paymentMethod: e.target.value})}
                      className="w-full px-3 py-2.5 bg-white/50 border border-high-ink text-[11px] font-bold uppercase focus:bg-white focus:outline-none"
                    >
                      <option>Cash</option>
                      <option>Bank</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-bold opacity-40 uppercase tracking-widest mb-1 block">Internal Notes</label>
                  <textarea 
                    value={formData.notes}
                    onChange={(e) => setFormData({...formData, notes: e.target.value})}
                    className="w-full px-3 py-2 border border-high-ink text-sm font-medium focus:bg-white focus:outline-none h-20 resize-none"
                    placeholder="Optional technical annotations..."
                  />
                </div>

                <div className="flex gap-3 pt-4">
                  <button 
                    type="button"
                    onClick={closeModal}
                    className="flex-1 py-3 border-2 border-high-ink text-[10px] font-bold uppercase tracking-widest hover:bg-high-ink hover:text-high-bg transition-colors cursor-pointer"
                  >
                    Abort
                  </button>
                  <button 
                    type="submit"
                    className="flex-1 py-3 bg-high-ink text-high-bg border-2 border-high-ink text-[10px] font-bold uppercase tracking-widest hover:invert transition-all cursor-pointer"
                  >
                    {editingExpense ? 'Commit Changes' : 'Initialize Log'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
